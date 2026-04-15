# Phase 2: Terminal Emulation - Research

**Researched:** 2026-04-15
**Domain:** Native terminal emulation (VT parser), Bun FFI, Zig build system, scrollback buffering
**Confidence:** HIGH

## Summary

Phase 2 extracts the libghostty-vt native terminal emulation library from the openmux reference and integrates it into Chofer as a new `native/zig-ghostty-wrapper` build target. The TypeScript emulator layer wraps the native C API (via Bun FFI `dlopen`) to provide a `ITerminalEmulator` interface that Phase 3+ can consume. This is purely an emulation engine -- no UI rendering, no input forwarding, no context integration.

The openmux reference provides a complete, production-tested implementation across ~15 TypeScript files and ~10 Zig source files. The primary challenge is extraction: the zig-ghostty-wrapper depends on a Ghostty submodule (`vendor/ghostty`) that provides the actual VT parser (Ghostty's `lib_vt.zig`), along with several Zig packages (wuffs, oniguruma, simdutf, highway, utfcpp, uucode). The existing `native/zig-pty` demonstrates the Bun FFI pattern and Zig build toolchain already working in this project. Chofer can follow the same approach -- a separate `native/zig-ghostty-wrapper/` directory with its own `build.zig` and `build.zig.zon`.

**Primary recommendation:** Copy the zig-ghostty-wrapper native code and TypeScript bindings from openmux, set up the Ghostty submodule as a dependency, simplify the TypeScript emulator to the v1 subset defined in CONTEXT.md, and wire PTY onData to emulator.write() in `src/services/pty.ts`.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Extract and use native libghostty-vt from openmux reference (`references/openmux/native/zig-ghostty-wrapper/`)
- Proven parser with full VT support: 256-color, cursor positioning, alternate screen, DEC modes
- Already Bun FFI compatible -- openmux demonstrates the binding pattern
- 10,000 line scrollback limit per agent (standard terminal default)
- When limit is hit, trim oldest lines (openmux uses `trimScrollback()` on the native side)
- Scrollback preserved across alternate screen entry/exit
- Implement dirty-row tracking: `isRowDirty(y)` / `markClean()` on native, `getDirtyUpdate()` on emulator layer
- Start with a minimal `ITerminalEmulator` subset for v1
- Required methods: `write()`, `resize()`, `dispose()`, `getScrollbackLength()`, `getScrollbackLine()`, `getDirtyUpdate()`, `getTerminalState()`, `getCursor()`, `isAlternateScreen()`, `getCursorKeyMode()`, `onUpdate()`, `onModeChange()`
- Skip for v1: Kitty graphics, search, mouse tracking, pixel size, terminal responses/drainResponses, setColors, onTitleChange, prefetchScrollbackLines
- Each agent gets its own emulator instance, created at spawn time alongside the PTY
- PTY `onData` callback feeds raw bytes into `emulator.write()`
- Emulator fires `onUpdate()` callback after processing
- Emulator lifecycle tied to PTY lifecycle: created on spawn, disposed on agent kill/exit

### Claude's Discretion
- Exact Zig build integration strategy (separate lib vs combined with zig-pty)
- Internal emulator module structure and file organization
- Cell type definitions and how to map GhosttyCell to Chofer's type system
- Whether to pool/reuse emulator instances or create fresh per agent
- Error handling for native FFI failures
- TerminalColors configuration (default palette)

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| TERM-01 | User can see live agent terminal output with colors and ANSI formatting | Native libghostty-vt parses all VT/ANSI sequences; GhosttyCell carries per-cell RGB fg/bg + bold/italic/underline/etc flags; cell-converter maps to TerminalCell type |
| TERM-02 | Terminal rendering uses dirty-row updates (only changed rows re-render) | Native render_state tracks per-row dirty bits; `isRowDirty(y)` / `markClean()` exposed via C API; emulator-updates.ts builds `DirtyTerminalUpdate` with only changed rows |
| TERM-03 | User can scroll up through agent's terminal history (scrollback buffer) | Native scrollback API: `getScrollbackLength()`, `getScrollbackLine(offset)`, `trimScrollback(lines)`; ScrollbackCache (LRU, 1000 lines) prevents redundant FFI calls |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| libghostty-vt (native) | Ghostty HEAD via submodule | VT sequence parsing, terminal state machine | Production-grade parser from Ghostty terminal; handles 256-color, true color, alternate screen, DEC modes, grapheme clustering |
| zig-ghostty-wrapper (native) | From openmux reference | C API wrapper around Ghostty's Terminal + RenderState | Provides stable, minimal FFI surface (lifecycle, render_state, scrollback, modes) |
| Bun FFI (`bun:ffi`) | Bun built-in | `dlopen` for loading `.dylib`/`.so` | Same pattern as existing zig-pty; no npm dependency needed |
| Zig | 0.16.0 (installed) | Build system for native libraries | Already in use for zig-pty; same version for zig-ghostty-wrapper |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| wuffs | Via Ghostty pkgs | Image/compression decoding | Required by Ghostty VT parser build |
| oniguruma | Via Ghostty pkgs | Regex engine for terminal | Required for Ghostty search (used in build even though search is v2) |
| simdutf | Via Ghostty pkgs | SIMD UTF validation | Performance optimization, enabled by default on non-WASM |
| highway | Via Ghostty pkgs | SIMD abstraction library | Required when SIMD enabled |
| utfcpp | Via Ghostty pkgs | UTF-8/16/32 conversion | Required when SIMD enabled |
| uucode | Via Ghostty URL | Unicode table generation | Required for Unicode property tables at build time |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| libghostty-vt | xterm.js | Pure JS, simpler build; but much slower for TUI-in-TUI, no native dirty tracking, React-oriented API |
| libghostty-vt | node-pty + raw ANSI parser | No proper state machine, would need to hand-roll alternate screen, scrollback, dirty tracking |
| Separate zig-ghostty-wrapper | Combined with zig-pty | Fewer build targets but tight coupling; separate is cleaner since they have different dependency trees |

**Installation / Build:**
```bash
# Set up Ghostty submodule (one-time)
git submodule add https://github.com/ghostty-org/ghostty.git vendor/ghostty

# Build native library
cd native/zig-ghostty-wrapper && zig build -Doptimize=ReleaseFast
```

## Architecture Patterns

### Recommended Project Structure
```
native/
  zig-ghostty-wrapper/
    build.zig                    # Zig build - ghostty dep, dynamic lib
    build.zig.zon                # Dependencies (vendor/ghostty, pkgs)
    include/
      zig-ghostty-wrapper/
        terminal.h               # C header for FFI consumers
    src/
      main.zig                   # Export table (comptime @export)
      terminal.zig               # Re-exports from sub-modules
      allocator.zig              # Allocator choice
      terminal/
        types.zig                # GhosttyCell, GhosttyDirty, GhosttyTerminalConfig
        lifecycle.zig            # new, free, resize, write, trimScrollback
        render_state.zig         # update, getCursor, isRowDirty, markClean, getViewport
        scrollback.zig           # getScrollbackLength, getScrollbackLine
        modes.zig                # isAlternateScreen, getMode, getKittyKeyboardFlags
        state.zig                # TerminalWrapper struct
        response_handler.zig     # VT response stream handling
    zig-out/lib/
      libghostty-vt.dylib       # Built artifact

vendor/
  ghostty/                       # Git submodule - Ghostty source

src/
  terminal/                      # NEW: TypeScript emulator layer
    types.ts                     # TerminalCell, TerminalState, DirtyTerminalUpdate, etc.
    ffi.ts                       # dlopen + symbol definitions for libghostty-vt
    native-terminal.ts           # GhosttyVtTerminal class (low-level FFI wrapper)
    emulator.ts                  # ChoferEmulator class implementing ITerminalEmulator
    emulator-interface.ts        # ITerminalEmulator interface (v1 subset)
    cell-converter.ts            # GhosttyCell -> TerminalCell conversion
    scrollback-cache.ts          # LRU cache for scrollback lines
    dirty-state.ts               # Build DirtyTerminalUpdate from native state
    utils.ts                     # getModes, extractLineText helpers
    index.ts                     # Public exports

  services/
    pty.ts                       # MODIFIED: wire emulator creation/disposal
    emulator.ts                  # NEW: emulator service (activeEmulators Map)
```

### Pattern 1: Bun FFI dlopen for Native Libraries
**What:** Load the compiled `.dylib` via `dlopen` from `bun:ffi`, define symbol signatures, call synchronously.
**When to use:** All interactions with libghostty-vt.
**Example:**
```typescript
// Source: references/openmux/src/terminal/ghostty-vt/ffi.ts
import { dlopen, FFIType } from "bun:ffi";

const libPath = resolveLibPath(); // Check env, zig-out, cwd fallbacks

export const ghostty = dlopen(libPath, {
  ghostty_terminal_new: {
    args: [FFIType.i32, FFIType.i32],
    returns: FFIType.pointer,
  },
  ghostty_terminal_write: {
    args: [FFIType.pointer, FFIType.pointer, FFIType.i32],
    returns: FFIType.void,
  },
  ghostty_render_state_update: {
    args: [FFIType.pointer],
    returns: FFIType.i32,
  },
  // ... remaining symbols
});
```

### Pattern 2: Native Terminal + TypeScript Emulator Layering
**What:** Two-layer architecture: thin native wrapper (`GhosttyVtTerminal`) that maps 1:1 to C API calls, then a higher-level emulator class that adds state management, callbacks, caching.
**When to use:** Always -- never call FFI symbols directly from application code.
**Example:**
```typescript
// Layer 1: Native terminal (1:1 FFI calls)
class GhosttyVtTerminal {
  private handle: Pointer;
  write(data: string | Uint8Array): void {
    const bytes = typeof data === "string" ? this.encoder.encode(data) : data;
    const buffer = toBuffer(bytes);
    ghostty.symbols.ghostty_terminal_write(this.handle, buffer, buffer.byteLength);
  }
  isRowDirty(y: number): boolean {
    return ghostty.symbols.ghostty_render_state_is_row_dirty(this.handle, y);
  }
}

// Layer 2: Emulator (state management, callbacks, caching)
class ChoferEmulator implements ITerminalEmulator {
  private terminal: GhosttyVtTerminal;
  private cachedState: TerminalState | null = null;
  private updateCallbacks = new Set<() => void>();

  write(data: string | Uint8Array): void {
    this.terminal.write(data);
    this.prepareUpdate(false);
    for (const cb of this.updateCallbacks) cb();
  }
}
```

### Pattern 3: Cell Pool for Zero-Allocation Viewport Reads
**What:** Pre-allocate a cell array matching viewport size; parse binary buffer into pool without allocation.
**When to use:** `getViewport()` -- called on every update, must be fast.
**Example:**
```typescript
// Source: references/openmux/src/terminal/ghostty-vt/terminal.ts
private initCellPool(): void {
  const totalCells = this._cols * this._rows;
  this.cellPool = [];
  for (let i = 0; i < totalCells; i++) {
    this.cellPool.push({ codepoint: 0, fg_r: 0, fg_g: 0, fg_b: 0, /* ... */ });
  }
}

private parseCellsIntoPool(buffer: Buffer, count: number): void {
  const view = new DataView(buffer.buffer, buffer.byteOffset, count * CELL_SIZE);
  for (let i = 0; i < count; i++) {
    const offset = i * CELL_SIZE;
    const cell = this.cellPool[i];
    cell.codepoint = view.getUint32(offset, true); // little-endian
    cell.fg_r = buffer[offset + 4];
    // ... mutate in place, no allocation
  }
}
```

### Pattern 4: Dirty-Row Tracking Flow
**What:** Native side tracks which rows changed; TypeScript side reads dirty flags, converts only changed rows, marks clean.
**When to use:** Every update cycle (write -> update -> check dirty -> convert -> markClean).
**Example:**
```typescript
// Source: references/openmux/src/terminal/ghostty-vt/emulator-updates.ts
const dirtyState = terminal.update();           // Returns NONE | PARTIAL | FULL
const shouldBuildFull = forceFull || dirtyState === DirtyState.FULL || !cachedState;
const viewport = shouldBuildFull || dirtyState !== DirtyState.NONE
  ? terminal.getViewport() : null;

if (shouldBuildFull) {
  // Rebuild all rows
} else if (viewport) {
  for (let y = 0; y < rows; y++) {
    if (!terminal.isRowDirty(y)) continue;     // Skip clean rows
    dirtyRows.set(y, convertLine(viewport.slice(y * cols, (y+1) * cols), cols, colors));
  }
}
terminal.markClean();                           // Reset dirty flags
```

### Pattern 5: Emulator Lifecycle Tied to PTY
**What:** Create emulator when PTY spawns, dispose when PTY exits/killed.
**When to use:** Always -- each agent has exactly one emulator.
**Example:**
```typescript
// In src/services/pty.ts or src/services/emulator.ts
const activeEmulators = new Map<string, ITerminalEmulator>();

export function spawnAgent(options: SpawnOptions): IPty {
  const pty = new Terminal(file, args, { cols, rows, cwd, env });

  // Create emulator alongside PTY
  const emulator = createEmulator(cols, rows);
  activeEmulators.set(agentId, emulator);

  // Wire PTY output -> emulator
  pty.onData((data: string) => {
    emulator.write(data);
  });

  // Clean up emulator on PTY exit
  pty.onExit(() => {
    const emu = activeEmulators.get(agentId);
    if (emu) {
      emu.dispose();
      activeEmulators.delete(agentId);
    }
  });

  return pty;
}
```

### Anti-Patterns to Avoid
- **Calling FFI symbols directly from components/services:** Always go through the GhosttyVtTerminal wrapper, never import `ghostty.symbols` outside the terminal module.
- **Allocating on every viewport read:** Use the cell pool pattern from openmux; creating new arrays every frame causes GC pressure.
- **Forgetting `markClean()` after reading dirty state:** Without marking clean, all rows stay dirty forever, defeating the optimization.
- **Sharing GhosttyCell references across updates:** The cell pool is mutated in-place; consumers must copy data or convert to TerminalCell before the next `getViewport()` call.
- **Disposing emulator before PTY:** Always dispose emulator after PTY is dead; writing to a disposed emulator is a no-op but a disposed emulator receiving FFI calls could crash.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| VT sequence parsing | Custom ANSI parser | libghostty-vt native terminal | Thousands of edge cases (DEC modes, alternate screen, grapheme clustering, 256-color, true color); hand-rolling takes months |
| Scrollback buffer | Ring buffer in JS | Ghostty's native paged memory | Page-based memory management, efficient eraseHistory, handles soft wrapping correctly |
| Dirty-row detection | Diff previous vs current state | Ghostty's built-in RenderState dirty tracking | Native-level tracking is free (set during write), JS-level diffing is O(rows*cols) per frame |
| Cell color resolution | Manual palette lookup | Ghostty's style system (palette/rgb/none resolution) | Handles named colors, palette indices, direct RGB, default colors, inverse attribute |
| Grapheme clustering | Unicode segmentation in JS | Ghostty's mode 2027 (grapheme_cluster) | Properly handles Hindi, Arabic, emoji ZWJ sequences as single visual units |
| OSC stripping | Regex-based ANSI stripper | `stripProblematicOscSequences()` from openmux | Precise stripping of title/notification OSCs while preserving color/cursor sequences |

**Key insight:** Terminal emulation is one of the most edge-case-heavy domains in software. Ghostty's parser handles everything from basic ANSI colors to DEC private modes, Kitty keyboard protocol, grapheme clusters, and soft-wrapped lines. Attempting to build even a subset would take weeks and produce an inferior result.

## Common Pitfalls

### Pitfall 1: Ghostty Submodule Not Initialized
**What goes wrong:** `zig build` fails with "dependency 'ghostty' not found" or similar.
**Why it happens:** The Ghostty source is a git submodule; `git clone` without `--recursive` skips it.
**How to avoid:** Add submodule setup to build instructions. Verify `vendor/ghostty/src/lib_vt.zig` exists before building.
**Warning signs:** Empty `vendor/ghostty/` directory (this is the current state in the openmux reference copy).

### Pitfall 2: Zig 0.16 API Breaking Changes
**What goes wrong:** Zig APIs from the Ghostty source may use patterns that changed in 0.16.
**Why it happens:** Ghostty tracks Zig nightly, which may differ from 0.16 stable. Phase 1 already encountered `std.Thread.Mutex` removal in 0.16.
**How to avoid:** Use the same Zig 0.16 already installed; if Ghostty requires newer APIs, pin the submodule to a known-compatible commit. The openmux reference uses a specific commit of Ghostty that works.
**Warning signs:** Compile errors mentioning removed stdlib APIs, `@import` failures for changed module paths.

### Pitfall 3: Native Library Path Resolution at Runtime
**What goes wrong:** `dlopen` fails because the `.dylib` is not where the loader expects it.
**Why it happens:** Library path resolution depends on runtime context (dev vs. compiled binary, cwd, process.execPath).
**How to avoid:** Follow the openmux pattern: check `GHOSTTY_VT_LIB` env var first, then `zig-out/lib/` relative to source, then relative to cwd. The zig-pty lib-loader.ts already demonstrates this pattern for Chofer.
**Warning signs:** "libghostty-vt shared library not found" error at startup.

### Pitfall 4: Buffer Size Mismatch in Cell Parsing
**What goes wrong:** Corrupted cell data, wrong colors, garbled text.
**Why it happens:** GhosttyCell is exactly 16 bytes (`CELL_SIZE = 16`). If the buffer offset or DataView interpretation is wrong by even 1 byte, all subsequent cells shift.
**How to avoid:** Use the exact binary layout from `types.zig`: `u32 codepoint, u8 fg_r, u8 fg_g, u8 fg_b, u8 bg_r, u8 bg_g, u8 bg_b, u8 flags, u8 width, u16 hyperlink_id, u8 grapheme_len, u8 _pad`. Total = 4+1+1+1+1+1+1+1+1+2+1+1 = 16 bytes.
**Warning signs:** Chinese characters appearing randomly, colors from one cell showing on another.

### Pitfall 5: Forgetting to Handle Alternate Screen Transitions
**What goes wrong:** After exiting vim/less, the terminal shows stale vim content instead of the previous scrollback.
**Why it happens:** The native render_state caches cells; when screen switches (normal <-> alternate), the cache must be fully invalidated.
**How to avoid:** The native `renderStateUpdate()` already detects screen switches and returns `FULL` dirty state. The emulator must check `isAlternateScreen()` changes in modes and clear scrollback cache on transitions. The openmux `shouldClearCacheOnUpdate()` pattern handles this.
**Warning signs:** Terminal content "stuck" after exiting a full-screen application.

### Pitfall 6: Scrollback Cache Invalidation on Content Shift
**What goes wrong:** Scrolled-back content shows wrong lines after new output pushes lines off the bottom.
**Why it happens:** When scrollback is at its limit (10k lines) and new content arrives, the oldest line is trimmed. Cached line offsets are now wrong (offset N now points to what was offset N+1).
**How to avoid:** The `ScrollbackCache.handleScrollbackChange()` method detects when `scrollbackDelta === 0 && isAtScrollbackLimit` and clears the cache. Copy this logic.
**Warning signs:** Scrollback lines repeat or skip when the buffer is full and new content arrives.

### Pitfall 7: write() Before Terminal Initialization Complete
**What goes wrong:** Crash or undefined behavior calling FFI on a null pointer.
**Why it happens:** If the native `ghostty_terminal_new` returns null (allocation failure), the handle is invalid.
**How to avoid:** Always check the return value of `ghostty_terminal_new`. The constructor in openmux throws if handle is null. Wrap emulator creation in a factory function that can return an error.
**Warning signs:** Segfault or Bun crash on first terminal write.

## Code Examples

### GhosttyCell Binary Layout (16 bytes)
```c
// Source: references/openmux/native/zig-ghostty-wrapper/include/zig-ghostty-wrapper/terminal.h
typedef struct {
    uint32_t codepoint;      // bytes 0-3  (little-endian u32)
    uint8_t fg_r, fg_g, fg_b; // bytes 4-6
    uint8_t bg_r, bg_g, bg_b; // bytes 7-9
    uint8_t flags;            // byte 10 (bold|italic|underline|strikethrough|inverse|invisible|blink|faint)
    uint8_t width;            // byte 11 (0=spacer, 1=narrow, 2=wide)
    uint16_t hyperlink_id;    // bytes 12-13 (little-endian u16)
    uint8_t grapheme_len;     // byte 14
    uint8_t _pad;             // byte 15
} GhosttyCell;

// Cell flags
#define GHOSTTY_CELL_BOLD          (1 << 0)
#define GHOSTTY_CELL_ITALIC        (1 << 1)
#define GHOSTTY_CELL_UNDERLINE     (1 << 2)
#define GHOSTTY_CELL_STRIKETHROUGH (1 << 3)
#define GHOSTTY_CELL_INVERSE       (1 << 4)
#define GHOSTTY_CELL_INVISIBLE     (1 << 5)
#define GHOSTTY_CELL_BLINK         (1 << 6)
#define GHOSTTY_CELL_FAINT         (1 << 7)
```

### TerminalCell Type (Chofer's internal type)
```typescript
// Adapted from: references/openmux/src/core/types.ts
export interface TerminalCell {
  char: string;
  fg: { r: number; g: number; b: number };
  bg: { r: number; g: number; b: number };
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  inverse: boolean;
  blink: boolean;
  dim: boolean;
  width: 1 | 2;
}
```

### Cell Conversion (GhosttyCell -> TerminalCell)
```typescript
// Source: references/openmux/src/terminal/ghostty-emulator/cell-converter.ts
export function convertCell(cell: GhosttyCell): TerminalCell {
  const fg = safeRgb(cell.fg_r, cell.fg_g, cell.fg_b);
  const bg = safeRgb(cell.bg_r, cell.bg_g, cell.bg_b);

  if (cell.width === 0) {
    return { char: ' ', fg, bg, bold: false, /* ... */ width: 1 };
  }

  const char = String.fromCodePoint(cell.codepoint || 32);
  return {
    char,
    fg,
    bg,
    bold: (cell.flags & CellFlags.BOLD) !== 0,
    italic: (cell.flags & CellFlags.ITALIC) !== 0,
    underline: (cell.flags & CellFlags.UNDERLINE) !== 0,
    strikethrough: (cell.flags & CellFlags.STRIKETHROUGH) !== 0,
    inverse: (cell.flags & CellFlags.INVERSE) !== 0,
    blink: (cell.flags & CellFlags.BLINK) !== 0,
    dim: (cell.flags & CellFlags.FAINT) !== 0,
    width: cell.width as 1 | 2,
  };
}
```

### Emulator Update Cycle
```typescript
// Source: references/openmux/src/terminal/ghostty-vt/emulator-updates.ts
export function prepareEmulatorUpdate(params: PrepareEmulatorUpdateParams): PrepareEmulatorUpdateResult {
  const { terminal, layout, colors, state, scrollbackCache } = params;

  // 1. Update native render state (computes dirty flags)
  const dirtyState = terminal.update();
  const cursor = terminal.getCursor();
  const scrollbackLength = terminal.getScrollbackLength();

  // 2. Decide if full rebuild needed
  const shouldBuildFull = state.forceFull || dirtyState === DirtyState.FULL || !state.cachedState;

  // 3. Get viewport only when something changed
  const viewport = shouldBuildFull || dirtyState !== DirtyState.NONE
    ? terminal.getViewport() : null;

  // 4. Build dirty rows (only changed rows converted)
  const { cachedState, dirtyRows, fullState } = buildDirtyState({
    terminal, viewport, cols: layout.cols, rows: layout.rows,
    colors, cachedState: state.cachedState, shouldBuildFull, cursor, modes: newModes,
  });

  // 5. Mark clean for next cycle
  terminal.markClean();

  return { cachedState, pendingUpdate, modes: newModes, prevModes, scrollState };
}
```

### Default Terminal Colors
```typescript
// Simplified from: references/openmux/src/terminal/terminal-colors.ts
export interface TerminalColors {
  foreground: number;  // 0xRRGGBB
  background: number;  // 0xRRGGBB
  palette: number[];   // 256 entries, 0xRRGGBB each
  isDefault: boolean;
}

export function getDefaultColors(): TerminalColors {
  return {
    foreground: 0xFFFFFF,
    background: 0x000000,
    palette: generate256Palette(),
    isDefault: true,
  };
}
```

### Library Path Resolution
```typescript
// Adapted from: references/openmux/src/terminal/ghostty-vt/ffi.ts
// Follow same pattern as native/zig-pty/ts/lib-loader.ts
function resolveLibPath(): string {
  const env = process.env.GHOSTTY_VT_LIB;
  if (env && existsSync(env)) return env;

  const ext = process.platform === "darwin" ? "dylib" : "so";
  const candidates = [
    join(dirname(process.execPath), `libghostty-vt.${ext}`),
    join(process.cwd(), "native", "zig-ghostty-wrapper", "zig-out", "lib", `libghostty-vt.${ext}`),
  ];

  for (const path of candidates) {
    if (existsSync(path)) return path;
  }
  throw new Error(`libghostty-vt not found. Checked: ${candidates.join(", ")}`);
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| xterm.js in JS | Native libghostty-vt via FFI | openmux architecture | 10-100x faster VT parsing; native dirty tracking; zero-copy viewport reads |
| Manual ANSI regex parsing | Ghostty Terminal state machine | Ghostty project | Full VT100/200/500 support, DEC modes, grapheme clusters |
| Zig 0.13-0.15 std.Thread | Zig 0.16 pthread wrappers | 2025-2026 | `std.Thread.Mutex` removed; custom `sync.zig` wrapping pthreads needed (already solved in Phase 1) |

**Deprecated/outdated:**
- xterm.js: Too slow for TUI-in-TUI scenarios; designed for browser, not native embedding
- node-pty's built-in parser: Minimal, no state machine, no scrollback management

## Open Questions

1. **Ghostty submodule commit compatibility with Zig 0.16**
   - What we know: openmux uses Ghostty as a submodule in `vendor/ghostty/`; the submodule in the reference copy is empty (not initialized). Zig 0.16.0 is installed.
   - What's unclear: Which Ghostty commit the openmux build.zig.zon was tested against; whether Ghostty HEAD builds with Zig 0.16.
   - Recommendation: Check the openmux git log or `.gitmodules` for the Ghostty commit hash. If HEAD doesn't build with Zig 0.16, pin to the known-good commit. Alternatively, use the Ghostty version that ships with the same Zig 0.16 era.

2. **SIMD Dependencies Build Complexity**
   - What we know: The build.zig enables SIMD by default on non-WASM targets, requiring simdutf, highway, and utfcpp packages plus C++ source compilation.
   - What's unclear: Whether SIMD can be disabled for v1 to simplify the build without significant performance impact.
   - Recommendation: Try with SIMD enabled first (matches openmux). If build fails, disable SIMD (`-Dsimd=false`). For a TUI displaying agent output, the non-SIMD path should be fast enough.

3. **OSC Stripping Necessity for Chofer's Use Case**
   - What we know: openmux strips OSC 0/1/2/7/9/10/11/12/22/23/777 before feeding to the emulator, handling titles separately.
   - What's unclear: Whether Chofer needs the same stripping, or if feeding raw PTY output directly to the emulator is sufficient for v1.
   - Recommendation: Include OSC stripping from the start. Without it, title change sequences can cause flicker, and color-set sequences can conflict with Chofer's color management. It's a small, self-contained function.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | bun:test + Zig test (native) |
| Config file | None -- `bun test` discovers `*.test.ts` files |
| Quick run command | `bun test src/terminal/` |
| Full suite command | `cd native/zig-ghostty-wrapper && zig build test && cd ../.. && bun test src/terminal/` |

### Phase Requirements -> Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| TERM-01 | ANSI colors and formatting parsed correctly | unit | `bun test src/terminal/emulator.test.ts -t "colors"` | Wave 0 |
| TERM-01 | VT sequences produce correct TerminalCell output | unit | `bun test src/terminal/cell-converter.test.ts` | Wave 0 |
| TERM-02 | Dirty rows tracked correctly on partial update | unit | `bun test src/terminal/emulator.test.ts -t "dirty"` | Wave 0 |
| TERM-02 | Only changed rows returned in DirtyTerminalUpdate | unit | `bun test src/terminal/dirty-state.test.ts` | Wave 0 |
| TERM-03 | Scrollback lines accessible up to 10k limit | unit | `bun test src/terminal/emulator.test.ts -t "scrollback"` | Wave 0 |
| TERM-03 | Scrollback trimmed when limit exceeded | unit | `bun test src/terminal/emulator.test.ts -t "trim"` | Wave 0 |
| TERM-03 | Alternate screen preserves scrollback | unit | `bun test src/terminal/emulator.test.ts -t "alternate"` | Wave 0 |
| ALL | Native library builds and loads | smoke | `cd native/zig-ghostty-wrapper && zig build -Doptimize=ReleaseFast` | Wave 0 |

### Sampling Rate
- **Per task commit:** `bun test src/terminal/`
- **Per wave merge:** Full Zig test + TS test suite
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `native/zig-ghostty-wrapper/` -- entire native library needs extraction
- [ ] `vendor/ghostty/` -- Git submodule setup needed
- [ ] `src/terminal/emulator.test.ts` -- covers TERM-01, TERM-02, TERM-03
- [ ] `src/terminal/cell-converter.test.ts` -- covers TERM-01 cell conversion
- [ ] `src/terminal/dirty-state.test.ts` -- covers TERM-02 dirty tracking
- [ ] Build script or instructions for `zig build` of zig-ghostty-wrapper

## Sources

### Primary (HIGH confidence)
- `references/openmux/native/zig-ghostty-wrapper/` -- Complete C API wrapper source (build.zig, build.zig.zon, all .zig sources, terminal.h)
- `references/openmux/src/terminal/ghostty-vt/` -- Complete TypeScript FFI bindings (ffi.ts, terminal.ts, emulator-core.ts, emulator.ts, types.ts, dirty-state.ts, scrollback.ts, emulator-updates.ts, osc-stripping.ts, utils.ts)
- `references/openmux/src/terminal/emulator-interface.ts` -- ITerminalEmulator interface definition
- `references/openmux/src/core/types.ts` -- TerminalCell, TerminalState, DirtyTerminalUpdate types
- `references/openmux/src/terminal/emulator-utils/` -- ScrollbackCache, state factories
- `references/openmux/src/terminal/ghostty-emulator/cell-converter.ts` -- GhosttyCell -> TerminalCell conversion
- `references/openmux/src/terminal/terminal-colors.ts` -- TerminalColors type, default palette generation
- `native/zig-pty/` -- Existing Zig build toolchain and Bun FFI pattern in Chofer
- `src/services/pty.ts` -- Existing PTY service (integration point for emulator wiring)

### Secondary (MEDIUM confidence)
- openmux CLAUDE.md -- Build commands, architecture overview, error handling patterns

### Tertiary (LOW confidence)
- None -- all findings are based on direct source code analysis of the reference implementation

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- Entire stack is directly copied from working reference implementation
- Architecture: HIGH -- Following proven openmux patterns with minimal simplification for v1
- Pitfalls: HIGH -- Pitfalls identified from actual code patterns and known Zig 0.16 issues already encountered in Phase 1
- Build integration: MEDIUM -- Ghostty submodule setup and SIMD dependency chain not yet tested in Chofer's environment

**Research date:** 2026-04-15
**Valid until:** 2026-05-15 (stable -- native library APIs don't change fast)
