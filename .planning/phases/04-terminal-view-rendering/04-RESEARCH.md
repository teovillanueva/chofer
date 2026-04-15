# Phase 4: Terminal View Rendering - Research

**Researched:** 2026-04-15
**Domain:** TUI terminal rendering, activity tracking, git context display
**Confidence:** HIGH

## Summary

Phase 4 builds the visual layer that displays live terminal output from AI agents in the TUI content area. The core challenge is rendering terminal cells (with full ANSI color/attribute support) into @opentui/solid's buffer system using the `renderAfter` callback pattern, consuming the reactive TerminalContext (Phase 3) and ITerminalEmulator (Phase 2) APIs already built. This also includes activity indicators in sidebar/tabs, a toggleable git context panel, and multi-agent tab switching with instant terminal rendering.

The openmux reference implementation provides a proven rendering pipeline: a `TerminalView` component that uses `renderAfter` to write cells directly to @opentui/core's `OptimizedBuffer` via `buffer.setCell()`. Chofer's version is significantly simpler since it does not need selection, copy mode, search, kitty graphics, or shim protocol support. The key patterns to adopt are: RGBA color caching for performance, row-based rendering with dirty tracking, cursor overlay rendering, and macrotask-deferred render coalescing.

For activity indicators and git context, these are standard Solid.js reactive patterns -- signals for unread state, polling intervals for git status, and simple `<Show>`/`<For>` component rendering.

**Primary recommendation:** Follow openmux's `renderAfter` + `OptimizedBuffer.setCell()` pattern for terminal rendering, but strip it down to the v1 subset (no selection/search/copy mode). Use RGBA caching to avoid GC pressure from creating RGBA objects per cell per frame.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Three visual states per agent: Active (spinner), Idle (gray dot), Needs input/finished (yellow dot)
- Dots in both tab bar and sidebar, session-level dot uses highest priority aggregation: yellow > spinner > gray
- Yellow "needs input" dot clears on tab focus
- Terminal fills entire content area below tab bar -- full pane, no extra borders/padding
- Scrolling managed by CLI agent; Chofer renders what emulator provides; scrollback via Phase 3 scrollBy/setScrollOffset
- Cursor is rendered even before input forwarding (Phase 5)
- Git context panel: right-side panel, branch name + changed files + status icons + diff stats
- Git panel auto-refresh via polling, toggleable with keyboard shortcut, hidden by default, fixed ~30 columns
- Multi-agent tab switching: instant render, all agents process output in background, no flash/animation
- Git panel refreshes on tab switch

### Claude's Discretion
- Empty cell rendering approach (transparent vs terminal-default background)
- Active tab vs mounted-but-hidden render strategy for inactive terminals
- Spinner animation character and timing
- How to detect "needs input" vs "idle" state (heuristic)
- Git poll interval duration
- Git panel toggle keyboard shortcut binding
- Git panel internal layout and styling
- Terminal renderer component architecture (row-based, cell-based, etc.)
- Cursor rendering style (block, underline, etc.)

### Deferred Ideas (OUT OF SCOPE)
- Full inline diff preview in git panel
- Git panel file selection/navigation with keyboard
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| ACTV-01 | Agents with new unread output show a visual activity indicator in sidebar/tabs | Activity state tracking via per-agent signals, aggregation logic for sidebar, spinner/dot rendering in TabBar and Sidebar |
| ACTV-02 | Activity indicator clears when user views that agent's terminal | Clear-on-focus pattern: reset unread flag when `setActiveAgent` is called, tied to TerminalContext version tracking |
| GIT-01 | Current git branch is displayed in session/agent UI | Git service functions (`git rev-parse --abbrev-ref HEAD`, `git status --porcelain`), polling timer, right-side panel component |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| @opentui/core | ^0.1.99 | OptimizedBuffer, RGBA, TextAttributes, rendering primitives | Already in project; provides the low-level buffer API for cell rendering |
| @opentui/solid | ^0.1.99 | useRenderer, renderAfter prop, useKeyboard, useTerminalDimensions | Already in project; Solid.js bridge for OpenTUI rendering |
| solid-js | 1.9.9 | createSignal, createEffect, createMemo, on, Show, For | Already in project; reactive primitives for all state management |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| solid-js/store | (bundled) | createStore, produce | Already used in SessionContext; extend for activity tracking state |
| Bun shell (child process) | (runtime) | git CLI subprocess for branch/status | Git panel polling -- spawn `git` commands via `Bun.spawn` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| renderAfter buffer writing | Solid.js `<text>` elements for each cell | Text elements would be extremely slow (thousands of DOM-like nodes); buffer writing is O(cells) with no reconciliation overhead |
| git CLI polling | libgit2 FFI | CLI is simpler, good enough at 5-10s intervals, no native build complexity |
| Per-cell RGBA.fromInts | Cached RGBA lookup | Caching avoids creating new RGBA objects per cell per frame; critical for 80x24 = 1920+ cells at 30fps |

## Architecture Patterns

### Recommended Project Structure
```
src/
  components/
    TerminalView.tsx        # Main terminal renderer (renderAfter pattern)
    GitPanel.tsx            # Right-side git context panel
    TabBar.tsx              # (modify) Add activity dots
    Sidebar.tsx             # (modify) Add activity dots
    ContentArea.tsx         # (modify) Wire TerminalView + GitPanel
    StatusBar.tsx           # (modify) Optional branch display
  services/
    git.ts                  # (extend) Add getBranch, getStatus, getChangedFiles
  contexts/
    ActivityContext.tsx      # Activity state tracking (or extend SessionContext)
  lib/
    rgba-cache.ts           # RGBA color cache utility
    cell-renderer.ts        # Row/cell rendering logic (pure functions)
```

### Pattern 1: renderAfter Buffer Writing (Terminal Rendering)
**What:** Use OpenTUI's `renderAfter` prop on a `<box>` element to get direct access to the `OptimizedBuffer` and write terminal cells via `buffer.setCell()`.
**When to use:** For the terminal view -- this is the ONLY viable approach for rendering 80x24+ terminal grids at interactive framerates.
**Example:**
```typescript
// Source: openmux TerminalView.tsx (adapted for Chofer)
import { RGBA } from '@opentui/core';
import { useRenderer } from '@opentui/solid';

function TerminalView(props: { agentId: string; width: number; height: number }) {
  const renderer = useRenderer();
  const terminal = useTerminal();

  // Version signal drives re-renders
  const version = () => terminal.getAgentVersion(props.agentId);

  // The render callback -- called by OpenTUI after layout
  const renderTerminal = (buffer: OptimizedBuffer) => {
    // Access version() to create reactive dependency
    void version();
    const emulator = terminal.getEmulator(props.agentId);
    if (!emulator) return;

    const scrollState = terminal.getScrollState(props.agentId);
    const update = emulator.getDirtyUpdate(scrollState);

    // Render each row
    for (let y = 0; y < update.rows; y++) {
      const row = update.isFull
        ? update.fullState?.cells[y]
        : update.dirtyRows.get(y) ?? null;
      if (!row) continue;
      renderRow(buffer, row, y, update.cols, offsetX, offsetY, update.cursor);
    }
  };

  return (
    <box
      width={props.width}
      height={props.height}
      renderAfter={renderTerminal}
    />
  );
}
```

### Pattern 2: RGBA Color Caching
**What:** Cache RGBA objects by RGB key to avoid allocating new objects per cell per frame.
**When to use:** Every cell render -- without caching, rendering creates 2 RGBA objects (fg+bg) per cell, which at 80x24 = 3840 allocations per frame.
**Example:**
```typescript
// Source: openmux terminal/rendering.ts (adapted)
import { RGBA } from '@opentui/core';

const rgbaCache = new Map<number, RGBA>();
const BLACK = RGBA.fromInts(0, 0, 0);
const WHITE = RGBA.fromInts(255, 255, 255);

function getCachedRGBA(r: number, g: number, b: number): RGBA {
  if ((r | g | b) === 0) return BLACK;
  if (r === 255 && g === 255 && b === 255) return WHITE;
  const key = (r << 16) | (g << 8) | b;
  let cached = rgbaCache.get(key);
  if (!cached) {
    cached = RGBA.fromInts(r, g, b);
    rgbaCache.set(key, cached);
  }
  return cached;
}
```

### Pattern 3: Activity State Tracking
**What:** Track per-agent "has unread output" and "activity type" via signals, clear on focus.
**When to use:** For ACTV-01 and ACTV-02 requirements.
**Example:**
```typescript
// Activity state per agent
type ActivityState = 'active' | 'idle' | 'needs-input';

// Track which agents have unread output (not currently focused)
const [unreadAgents, setUnreadAgents] = createSignal<Set<string>>(new Set());

// When terminal version bumps for a non-active agent, mark unread
createEffect(() => {
  // Compare version changes for all agents except active
  // If agent is not focused and version changed, add to unread set
});

// When user focuses an agent, clear its unread flag
function onAgentFocus(agentId: string) {
  setUnreadAgents(prev => {
    const next = new Set(prev);
    next.delete(agentId);
    return next;
  });
}
```

### Pattern 4: Git Polling Service
**What:** Periodically run git commands to get branch name and file status for the active session's worktree.
**When to use:** For GIT-01 requirement and the git context panel.
**Example:**
```typescript
async function getGitBranch(cwd: string): Promise<string> {
  const proc = Bun.spawn(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const exitCode = await proc.exited;
  if (exitCode !== 0) return 'unknown';
  return (await new Response(proc.stdout).text()).trim();
}

async function getGitStatus(cwd: string): Promise<GitFileStatus[]> {
  const proc = Bun.spawn(['git', 'status', '--porcelain', '-uall'], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const exitCode = await proc.exited;
  if (exitCode !== 0) return [];
  const output = (await new Response(proc.stdout).text()).trim();
  return parseGitStatus(output);
}

async function getGitDiffStats(cwd: string): Promise<DiffStats> {
  const proc = Bun.spawn(['git', 'diff', '--stat', '--numstat'], {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  // Parse numstat for per-file +/- counts
}
```

### Anti-Patterns to Avoid
- **Creating Solid.js `<text>` elements for each terminal cell:** Would create thousands of reactive nodes, causing massive reconciliation overhead. Use `renderAfter` buffer writing instead.
- **Allocating new RGBA per cell per frame:** GC pressure from 3840+ allocations per frame at 30fps. Use RGBA cache.
- **Polling git on every render frame:** Git commands take 10-50ms. Poll on a timer (5-10s interval), not on every version bump.
- **Re-rendering entire terminal on every update:** Use dirty row tracking from `getDirtyUpdate()` to only write changed rows to the buffer.
- **Destructuring computed getters from context:** Solid.js reactivity trap -- always access computed values via the context object, never destructure.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| RGBA color objects | Manual Float32Array manipulation | `RGBA.fromInts(r, g, b)` from @opentui/core | RGBA handles float normalization, buffer management |
| Text attributes bitmask | Custom bit flags | `TextAttributes` from @opentui/core + `createTextAttributes()` | OpenTUI renderer expects its own attribute format |
| Buffer cell writing | Custom terminal output sequence generation | `buffer.setCell(x, y, char, fg, bg, attributes)` | OptimizedBuffer handles all terminal escape sequence generation |
| Terminal state diffing | Custom diff algorithm | `emulator.getDirtyUpdate(scrollState)` | Emulator already tracks dirty rows natively |
| Git parsing | Custom git output parser | `Bun.spawn` with standard git porcelain format | Porcelain format is machine-readable by design |
| Render scheduling | Custom requestAnimationFrame loop | `renderer.requestRender()` from useRenderer() | OpenTUI manages frame timing and batching |

**Key insight:** The rendering pipeline is already built by @opentui/core and libghostty-vt -- this phase is about connecting them via the `renderAfter` hook and adding UI chrome (dots, panels).

## Common Pitfalls

### Pitfall 1: Reactive Dependency in renderAfter Callback
**What goes wrong:** The `renderAfter` callback is not automatically re-triggered by Solid.js reactivity. It runs on OpenTUI's render cycle, not Solid's.
**Why it happens:** `renderAfter` is an imperative callback, not a reactive computation. Accessing signals inside it does not create dependencies.
**How to avoid:** Use `createEffect` + `on(version, () => renderer.requestRender())` to trigger re-renders when version changes. The `renderAfter` callback reads the latest state each time it runs.
**Warning signs:** Terminal not updating despite version signal incrementing.

### Pitfall 2: Wide Character (CJK/Emoji) Spacer Cells
**What goes wrong:** Characters with width=2 occupy two cell positions. The second position is a "spacer cell" that should not overwrite the wide character.
**Why it happens:** The buffer uses a fixed grid; wide characters span two columns but the second column still has a cell entry.
**How to avoid:** Track `prevCellWasWide` flag and skip rendering the spacer cell (or render with `drawChar(0, ...)` to mark as continuation). Openmux's `renderRow` demonstrates this pattern.
**Warning signs:** CJK characters appearing corrupted or doubled.

### Pitfall 3: RGBA Object Allocation Pressure
**What goes wrong:** Rendering 80x24 terminal at 30fps creates 115,000+ RGBA objects per second if not cached, causing GC pauses and frame drops.
**Why it happens:** Each `RGBA.fromInts()` allocates a new Float32Array-backed object.
**How to avoid:** Implement an RGBA cache keyed by `(r << 16) | (g << 8) | b` with pre-allocated BLACK/WHITE constants.
**Warning signs:** Visible jank, GC pauses in profiler, high memory churn.

### Pitfall 4: Git Polling Blocking the Event Loop
**What goes wrong:** `Bun.spawn` for git commands is async but `await proc.exited` + stdout reading can delay if the repo is large.
**Why it happens:** Large repos with many changed files can make `git status` take 100ms+.
**How to avoid:** Use a polling interval (5-10 seconds), run git commands non-blocking with `setTimeout`, and never block on git in the render path. If a poll is still running when the next interval fires, skip it.
**Warning signs:** UI freezing briefly every N seconds.

### Pitfall 5: Scroll State Stale on Tab Switch
**What goes wrong:** Switching to a previously scrolled-back agent shows stale viewport position.
**Why it happens:** Scroll state is per-agent in TerminalContext but if new output arrived while agent was in background, the viewportOffset may be invalid.
**How to avoid:** When switching to an agent, if `isAtBottom` was true, keep it at bottom. The existing TerminalContext already handles this with `scrollbackLength` tracking in the `onUpdate` callback.
**Warning signs:** Terminal jumps to wrong scroll position on tab switch.

### Pitfall 6: Cursor Rendering When Scrolled Back
**What goes wrong:** Cursor appears at wrong position when user has scrolled back in history.
**Why it happens:** Cursor position is in live viewport coordinates, but scrolled-back view shows historical content.
**How to avoid:** Only render cursor when `isAtBottom` (viewportOffset === 0). When scrolled back, hide the cursor. This matches openmux's approach: `isAtBottom && cursorVisible && cursorY === screenY && cursorX === x`.
**Warning signs:** Ghost cursor appearing in scrollback history.

## Code Examples

### Row Rendering Function
```typescript
// Source: openmux cell-rendering.ts (adapted for Chofer's simpler needs)
import { RGBA, TextAttributes } from '@opentui/core';
import type { OptimizedBuffer } from '@opentui/core';
import type { TerminalCell, TerminalCursor } from '../terminal/types';
import { getCachedRGBA } from '../lib/rgba-cache';

const BLACK = RGBA.fromInts(0, 0, 0);
const WHITE = RGBA.fromInts(255, 255, 255);

function renderRow(
  buffer: OptimizedBuffer,
  row: TerminalCell[] | null,
  rowIndex: number,
  cols: number,
  offsetX: number,
  offsetY: number,
  cursor: TerminalCursor,
  isAtBottom: boolean,
): void {
  let prevCellWasWide = false;

  for (let x = 0; x < cols; x++) {
    const cell = row?.[x] ?? null;

    if (!cell) {
      buffer.setCell(x + offsetX, rowIndex + offsetY, ' ', BLACK, BLACK, 0);
      prevCellWasWide = false;
      continue;
    }

    // Skip spacer cell after wide character
    if (prevCellWasWide) {
      prevCellWasWide = false;
      continue;
    }

    // Resolve colors
    let fgR = cell.fg.r, fgG = cell.fg.g, fgB = cell.fg.b;
    let bgR = cell.bg.r, bgG = cell.bg.g, bgB = cell.bg.b;

    if (cell.dim) {
      fgR = Math.floor(fgR * 0.5);
      fgG = Math.floor(fgG * 0.5);
      fgB = Math.floor(fgB * 0.5);
    }

    if (cell.inverse) {
      [fgR, bgR] = [bgR, fgR];
      [fgG, bgG] = [bgG, fgG];
      [fgB, bgB] = [bgB, fgB];
    }

    let fg = getCachedRGBA(fgR, fgG, fgB);
    let bg = getCachedRGBA(bgR, bgG, bgB);

    // Cursor overlay (block cursor: swap fg/bg)
    const isCursor = isAtBottom && cursor.visible &&
                     cursor.y === rowIndex && cursor.x === x;
    if (isCursor) {
      fg = bg;
      bg = WHITE;
    }

    // Build attributes
    let attributes = 0;
    if (cell.bold) attributes |= TextAttributes.BOLD;
    if (cell.italic) attributes |= TextAttributes.ITALIC;
    if (cell.underline) attributes |= TextAttributes.UNDERLINE;
    if (cell.strikethrough) attributes |= TextAttributes.STRIKETHROUGH;

    buffer.setCell(
      x + offsetX,
      rowIndex + offsetY,
      cell.char || ' ',
      fg,
      bg,
      attributes,
    );

    prevCellWasWide = cell.width === 2;
  }
}
```

### TerminalView Component Structure
```typescript
// Source: openmux TerminalView.tsx pattern (simplified for Chofer)
import { createEffect, on } from 'solid-js';
import { useRenderer } from '@opentui/solid';
import type { OptimizedBuffer } from '@opentui/core';

function TerminalView(props: {
  agentId: string;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}) {
  const renderer = useRenderer();
  const terminal = useTerminal();

  // Trigger OpenTUI re-render when terminal version changes
  createEffect(
    on(
      () => terminal.getAgentVersion(props.agentId),
      () => renderer.requestRender(),
    )
  );

  // Also re-render on resize
  createEffect(
    on(
      [() => props.width, () => props.height],
      () => {
        setTimeout(() => renderer.requestRender(), 0);
      }
    )
  );

  const render = (buffer: OptimizedBuffer) => {
    // Read version to ensure this runs with latest data
    void terminal.getAgentVersion(props.agentId);

    const emulator = terminal.getEmulator(props.agentId);
    if (!emulator) {
      // Render empty terminal (black background)
      fillBlack(buffer, props);
      return;
    }

    const scrollState = terminal.getScrollState(props.agentId);
    const update = emulator.getDirtyUpdate(scrollState);

    // Full or incremental rendering
    const rows = Math.min(update.rows, props.height);
    const cols = Math.min(update.cols, props.width);
    const isAtBottom = scrollState.isAtBottom;

    for (let y = 0; y < rows; y++) {
      const row = update.isFull
        ? update.fullState?.cells[y] ?? null
        : update.dirtyRows.get(y) ?? cachedRows[y] ?? null;
      renderRow(buffer, row, y, cols, props.offsetX, props.offsetY,
               update.cursor, isAtBottom);
    }
  };

  return (
    <box
      width={props.width}
      height={props.height}
      renderAfter={render}
    />
  );
}
```

### Activity Indicator Rendering in TabBar
```typescript
// Inline with existing TabBar pattern
function getActivityDot(agentId: string, isActive: boolean): string {
  if (isActive) return ''; // Active agent -- no dot needed, they're viewing it
  const activity = getAgentActivity(agentId);
  switch (activity) {
    case 'active': return '\u25CF ';   // Filled circle (spinning in real impl)
    case 'needs-input': return '\u25CF '; // Yellow dot (colored via fg prop)
    case 'idle': return '\u25CF ';       // Gray dot
    default: return '';
  }
}

// In TabBar render:
// <text fg={dotColor}>{dot}</text><text>{agent.name}</text>
```

### Git Service Functions
```typescript
// Source: existing git.ts pattern (Bun.spawn)
interface GitFileStatus {
  path: string;
  status: 'M' | 'A' | 'D' | 'R' | '??' | string;
  additions: number;
  deletions: number;
}

interface GitContext {
  branch: string;
  files: GitFileStatus[];
  totalAdditions: number;
  totalDeletions: number;
}

async function getGitContext(cwd: string): Promise<GitContext> {
  const [branch, statusOutput, diffOutput] = await Promise.all([
    runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']),
    runGit(cwd, ['status', '--porcelain', '-uall']),
    runGit(cwd, ['diff', '--numstat']),
  ]);

  const files = parseStatusOutput(statusOutput);
  const diffStats = parseDiffNumstat(diffOutput);
  // Merge diff stats into file list...

  return { branch, files, totalAdditions, totalDeletions };
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| React-style VDOM for terminal cells | Direct buffer writing via renderAfter | @opentui/solid design | Eliminates reconciliation overhead for terminal grids |
| node-pty + xterm.js | zig-pty + libghostty-vt + custom renderer | openmux architecture | Native performance, no browser dependency |
| Full terminal re-render on any change | Dirty row tracking (getDirtyUpdate) | Phase 2 design | Only changed rows written to buffer per frame |

**Key current patterns:**
- OpenTUI's `renderAfter` prop provides direct `OptimizedBuffer` access -- this is the intended way to do custom rendering
- `useRenderer().requestRender()` triggers a new frame -- call it when data changes
- `TextAttributes` from @opentui/core is the standard bitmask format for bold/italic/underline/strikethrough
- `RGBA.fromInts(r, g, b)` creates color objects; cache them to avoid allocation pressure

## Discretion Recommendations

### Empty cell rendering: Use terminal-default black background
**Recommendation:** Render empty/null cells as space character with `BLACK` bg. This matches terminal convention and avoids transparency artifacts.

### Inactive terminal strategy: Keep all mounted, render only active
**Recommendation:** All agents stay registered in TerminalContext (already processing output in background via Phase 3). Only the active agent's `renderAfter` callback writes to the buffer. No need to mount/unmount -- just conditionally render the TerminalView for the active agent. This gives instant tab switching since state is always current.

### Spinner animation: Use braille spinner characters at 100ms interval
**Recommendation:** Cycle through `['|', '/', '-', '\\']` or Unicode braille pattern dots `['\u2801', '\u2802', '\u2804', '\u2840', '\u2820', '\u2810', '\u2808', '\u2800']` at ~100ms. Simple `setInterval` updating a signal.

### "Needs input" detection heuristic
**Recommendation:** Heuristic based on output timing: if agent has a running PTY process, has not produced output in >3 seconds, and the last output line looks like a prompt (ends with `>`, `$`, `?`, or contains "y/n"), mark as "needs-input". For v1, a simpler approach: just use "idle" state (no output for 3s with process running) vs "active" (output within last 1s). The yellow "needs input" state can be deferred to a refinement since reliable prompt detection is hard.

### Git poll interval: 5 seconds
**Recommendation:** 5 seconds balances freshness vs overhead. Skip poll if previous poll is still running. Clear and re-poll immediately on tab switch.

### Git panel toggle shortcut: Ctrl+G
**Recommendation:** `Ctrl+G` for "Git panel" -- memorable, not conflicting with existing shortcuts (Ctrl+K = palette, Ctrl+N = new agent, Ctrl+S = new session).

### Cursor rendering style: Block cursor (reverse video)
**Recommendation:** Block cursor (swap fg/bg at cursor position) -- standard terminal behavior and simplest to implement. This is what openmux does.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | bun:test |
| Config file | bunfig.toml (preload configured) |
| Quick run command | `bun test src/components/__tests__/` |
| Full suite command | `bun test` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| ACTV-01 | Unread output creates activity indicator | unit | `bun test src/components/__tests__/activity.test.ts -t "marks unread"` | Wave 0 |
| ACTV-02 | Activity clears on focus | unit | `bun test src/components/__tests__/activity.test.ts -t "clears on focus"` | Wave 0 |
| GIT-01 | Git branch displayed | unit | `bun test src/services/__tests__/git-context.test.ts -t "branch"` | Wave 0 |
| N/A | RGBA cache correctness | unit | `bun test src/lib/__tests__/rgba-cache.test.ts` | Wave 0 |
| N/A | Row rendering (cell colors, cursor, wide chars) | unit | `bun test src/lib/__tests__/cell-renderer.test.ts` | Wave 0 |
| N/A | Git status parsing | unit | `bun test src/services/__tests__/git-context.test.ts -t "parse"` | Wave 0 |

### Sampling Rate
- **Per task commit:** `bun test src/components/__tests__/ src/lib/__tests__/ src/services/__tests__/`
- **Per wave merge:** `bun test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/lib/__tests__/rgba-cache.test.ts` -- covers RGBA caching logic
- [ ] `src/lib/__tests__/cell-renderer.test.ts` -- covers row rendering (colors, cursor, wide chars, attributes)
- [ ] `src/services/__tests__/git-context.test.ts` -- covers git branch/status parsing, covers GIT-01
- [ ] `src/components/__tests__/activity.test.ts` -- covers activity state tracking, covers ACTV-01, ACTV-02

## Open Questions

1. **TextAttributes exact bitmask values**
   - What we know: @opentui/core exports `TextAttributes` with `BOLD`, `ITALIC`, `UNDERLINE`, `STRIKETHROUGH` etc. as numeric properties
   - What's unclear: The exact numeric values (are they 1, 2, 4, 8... or different?). Openmux defines its own `ATTR_BOLD = 1`, `ATTR_ITALIC = 4` in `rendering.ts`
   - Recommendation: Import `TextAttributes` directly from `@opentui/core` and use its values. If they don't match, verify at runtime with a simple test.

2. **renderAfter callback `this` binding**
   - What we know: The type signature shows `renderAfter?: (this: T, buffer: OptimizedBuffer, deltaTime: number) => void` -- the callback receives the Renderable as `this`
   - What's unclear: Whether `this` provides useful information like the element's absolute position for `offsetX`/`offsetY`
   - Recommendation: Pass `offsetX`/`offsetY` explicitly via props. Do not rely on `this` binding.

3. **Buffer coordinate system for nested elements**
   - What we know: OpenTUI `<box>` elements have position/size. `renderAfter` provides the buffer.
   - What's unclear: Whether `buffer.setCell(0, 0, ...)` writes relative to the box or absolute to the screen. Openmux passes explicit `offsetX`/`offsetY` suggesting it may be absolute.
   - Recommendation: Start with (0,0) relative assumption. If rendering appears at wrong position, switch to absolute coordinates using the box's computed position. Test empirically during implementation.

## Sources

### Primary (HIGH confidence)
- openmux reference `src/components/TerminalView.tsx` -- renderAfter pattern, subscription setup
- openmux reference `src/components/terminal-view/cell-rendering.ts` -- renderRow, getCellColors, wide char handling
- openmux reference `src/components/terminal-view/terminal-renderer.ts` -- full render pipeline
- @opentui/core `buffer.d.ts` -- `OptimizedBuffer.setCell()`, `drawChar()` API
- @opentui/core `Renderable.d.ts` -- `renderAfter` / `renderBefore` type signatures
- @opentui/core `types.d.ts` -- `TextAttributes` bitmask values
- @opentui/core `lib/RGBA.d.ts` -- `RGBA.fromInts()`, `RGBA.fromHex()` constructors
- @opentui/solid `src/elements/hooks.d.ts` -- `useRenderer()` returns `CliRenderer`
- Existing Chofer code: `TerminalContext.tsx`, `emulator-interface.ts`, `types.ts`

### Secondary (MEDIUM confidence)
- openmux `terminal/rendering.ts` -- RGBA caching pattern, attribute constants
- openmux `terminal-view/row-fetching.ts` -- scrollback row fetch strategy
- openmux `terminal-view/scrollback-guard.ts` -- deferred rendering during scroll

### Tertiary (LOW confidence)
- TextAttributes exact numeric values -- inferred from openmux usage, not directly verified from @opentui/core source (minified)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries already in use, APIs verified from type declarations
- Architecture: HIGH -- openmux provides battle-tested reference implementation with identical stack
- Pitfalls: HIGH -- directly observed in openmux's handling of same problems
- Git service: MEDIUM -- standard Bun.spawn + git CLI pattern, but polling specifics need empirical tuning
- Activity indicators: MEDIUM -- "needs input" heuristic is inherently fuzzy

**Research date:** 2026-04-15
**Valid until:** 2026-05-15 (stable -- core APIs unlikely to change)
