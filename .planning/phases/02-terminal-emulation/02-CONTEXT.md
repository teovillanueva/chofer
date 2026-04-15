# Phase 2: Terminal Emulation - Context

**Gathered:** 2026-04-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Parse VT/ANSI sequences from agent PTY output into structured screen buffer state with scrollback history. This phase delivers the emulation engine — no UI rendering, no input forwarding, no context layer integration. Downstream phases (3, 4) consume the emulator interface to display terminal content.

</domain>

<decisions>
## Implementation Decisions

### VT parser approach
- Extract and use native libghostty-vt from openmux reference (`references/openmux/native/zig-ghostty-wrapper/`)
- Proven parser with full VT support: 256-color, cursor positioning, alternate screen, DEC modes
- Already Bun FFI compatible — openmux demonstrates the binding pattern (`references/openmux/src/terminal/ghostty-vt/terminal.ts`)
- Researcher should investigate extraction steps, build integration with existing `native/zig-pty/` toolchain, and any vendor/submodule dependencies

### Scrollback buffer
- 10,000 line scrollback limit per agent (standard terminal default)
- When limit is hit, trim oldest lines (openmux uses `trimScrollback()` on the native side)
- Scrollback preserved across alternate screen entry/exit — when agent opens vim/less then exits, prior scrollback is still accessible
- This is standard terminal behavior and libghostty-vt handles alternate screen buffer switching natively

### Dirty-row optimization
- Implement dirty-row tracking so only changed rows are reported (TERM-02 requirement)
- openmux pattern: `isRowDirty(y)` / `markClean()` on the native terminal, plus `getDirtyUpdate()` on the emulator layer
- This is a performance foundation — Phase 4 (rendering) consumes dirty updates to avoid full-screen redraws

### Emulator interface scope
- Start with a minimal `ITerminalEmulator` subset for v1 — not the full openmux interface
- Required methods: `write()`, `resize()`, `dispose()`, `getScrollbackLength()`, `getScrollbackLine()`, `getDirtyUpdate()`, `getTerminalState()`, `getCursor()`, `isAlternateScreen()`, `getCursorKeyMode()`, `onUpdate()`, `onModeChange()`
- Skip for v1: Kitty graphics, search, mouse tracking, pixel size, terminal responses/drainResponses, setColors, onTitleChange, prefetchScrollbackLines
- Interface should be designed for extensibility — v2 features (TERM-04 search, Kitty images) can be added later without breaking changes

### PTY-to-emulator data flow
- Each agent gets its own emulator instance, created at spawn time alongside the PTY
- PTY `onData` callback feeds raw bytes into `emulator.write()`
- Emulator fires `onUpdate()` callback after processing — downstream consumers (Phase 3 context, Phase 4 renderer) subscribe to this
- Emulator lifecycle tied to PTY lifecycle: created on spawn, disposed on agent kill/exit

### Claude's Discretion
- Exact Zig build integration strategy (separate lib vs combined with zig-pty)
- Internal emulator module structure and file organization
- Cell type definitions and how to map GhosttyCell to Chofer's type system
- Whether to pool/reuse emulator instances or create fresh per agent
- Error handling for native FFI failures
- TerminalColors configuration (default palette)

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `native/zig-pty/`: Zig build toolchain already set up, Bun FFI pattern established
- `src/services/pty.ts`: PTY service with `spawnAgent()` returning `IPty`, `getAgentPty()` for retrieval — hook point for emulator creation
- `references/openmux/native/zig-ghostty-wrapper/`: Full libghostty-vt wrapper with C API and Zig build
- `references/openmux/src/terminal/ghostty-vt/terminal.ts`: `GhosttyVtTerminal` class — Bun FFI bindings for the native terminal
- `references/openmux/src/terminal/ghostty-vt/emulator.ts`: `GhosttyVTEmulator` class — higher-level emulator wrapping the native terminal
- `references/openmux/src/terminal/emulator-interface.ts`: `ITerminalEmulator` interface — the abstraction layer

### Established Patterns
- Bun FFI via `dlopen` for native library access (zig-pty demonstrates this)
- Service modules in `src/services/` export functions consumed by SessionContext
- `IPty` interface has `onData(callback)` for reading PTY output — this is the feed point for emulator
- Zig build with `zig build -Doptimize=ReleaseFast` for native libraries

### Integration Points
- `src/services/pty.ts` `spawnAgent()` — create emulator alongside PTY, wire `onData` → `emulator.write()`
- `activePtys` Map — extend or create parallel `activeEmulators` Map keyed by agent ID
- `pty.onExit()` handler — dispose emulator when PTY exits
- `killAgent()` — dispose emulator before/with PTY cleanup
- Phase 3 will consume emulator instances via a new `getAgentEmulator()` function

</code_context>

<specifics>
## Specific Ideas

No specific requirements — this is infrastructure. User wants agent output to be correctly parsed with colors and formatting intact, dirty-row updates working for performance, and 10k line scrollback. The implementation approach (native Ghostty VT) follows the proven openmux reference.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 02-terminal-emulation*
*Context gathered: 2026-04-15*
