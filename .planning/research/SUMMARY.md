# Project Research Summary

**Project:** Chofer
**Domain:** Terminal-based AI agent multiplexer with embedded PTY processes
**Researched:** 2026-04-15
**Confidence:** HIGH

## Executive Summary

Chofer is a terminal-based TUI for managing multiple AI coding agents (Claude, Codex) across repository sessions. Research shows this domain combines two mature patterns: terminal multiplexing (tmux/zellij) and PTY process management. The proven stack for this exact use case is **zig-pty** (native PTY library) + **libghostty-vt** (VT terminal emulator) + **Bun FFI** + **Solid.js + @opentui** for the TUI layer. This is validated by openmux, a production terminal multiplexer using the identical base stack.

The recommended approach is layered architecture: PTY Service Layer (spawn/destroy lifecycle) → Terminal Emulation Layer (VT parsing, screen state) → Context Layer (Solid.js bridge, subscriptions) → UI Components (reactive rendering). The critical architectural insight is that PTY I/O is async/event-driven while terminal emulation is sync/state-driven, requiring a subscription layer with careful resource cleanup to bridge the two.

Key risks center on resource management: PTY file descriptor leaks, zombie processes, and terminal emulator buffer overflow. These are mitigated through explicit resource disposal patterns (using AsyncDisposableStack), process group cleanup (kill entire process groups, not just PTY masters), and scrollback limits with event loop yielding. The reference implementation (openmux) provides working patterns for all these challenges.

## Key Findings

### Recommended Stack

The stack is battle-tested in openmux, a production terminal multiplexer with the same base technologies (Bun 1.1.15, Solid.js 1.9.12, @opentui 0.1.99). All components are proven compatible and optimized for Bun's FFI system.

**Core technologies:**
- **zig-pty** (PTY spawning/management) — Custom Zig library with Bun FFI bindings, 53KB binary, proven in openmux. Avoids node-pty incompatibility with Bun and bun-pty read-loop fragmentation issues.
- **libghostty-vt** (Terminal emulation) — Ghostty's VT parser wrapped in Zig, handles full ANSI/VT sequences with dirty-row optimization. Production-grade parser with scrollback, alternate screen, mouse tracking, Kitty graphics protocol.
- **Bun + Solid.js + @opentui** (Runtime + UI) — Already in place. Bun FFI for native bindings, Solid.js fine-grained reactivity for performance, @opentui for terminal rendering.
- **Event-driven architecture** (Process lifecycle) — PTY onData → emulator write → UI subscription → reactive update. Async spawn prevents UI blocking, subscription cleanup prevents leaks.

**Critical version requirements:**
- Bun ≥1.0.0 (FFI support required)
- Zig ≥0.11.0 (to build native libraries)
- TypeScript ^6.0.2 (peer dependency)

**Build process:**
Native libraries (zig-pty, libghostty-vt) must be compiled from source before running the app. Requires scripts to build Zig code and generate TypeScript FFI wrappers.

### Expected Features

Research identifies clear tiers of features based on terminal multiplexer patterns and openmux reference.

**Must have (table stakes):**
- PTY-based agent execution — Core functionality, agents run as real terminal processes
- Terminal rendering — Live output with colors, cursor, ANSI codes (VT parsing required)
- Session persistence — Sessions survive app restart (industry standard)
- Multiple concurrent agents — Parallel execution across repos
- Input forwarding to focused agent — Type into agent terminals
- Agent status visibility — See running/stopped/errored at a glance
- Terminal resize handling — Dimension changes propagate to PTYs
- Process cleanup on exit — Agents terminate when app closes (v1 scope)

**Should have (competitive differentiators):**
- Cross-repository agent overview — See all agents across repos in aggregate view (openmux pattern)
- Terminal scrollback — Review agent history (build logs, error traces)
- Auto-spawn on creation — Reduce friction, agent creation = immediate start
- Activity indicators — Visual shimmer when agent has new output
- Terminal search — Find text in output (libghostty-vt supports this)
- Copy mode — Select and copy terminal text with keyboard (tmux pattern)

**Defer (v2+):**
- Detach/reattach — Background persistence, requires shim process architecture (openmux has this, very high complexity)
- Split panes within session — Multiple agent views side-by-side (layout management complexity)
- Agent pause/resume — SIGSTOP/SIGCONT with PTY state preservation
- Terminal images — Kitty graphics protocol (high complexity)
- Agent output filtering — PTY data interception + regex

### Architecture Approach

Terminal multiplexers use layered architecture separating PTY lifecycle (async I/O), terminal emulation (sync state management), and UI rendering (reactive updates). The key pattern is subscription-based state propagation with dirty-row optimization to avoid full-screen redraws.

**Major components:**
1. **PTY Service Layer** — Manages PTY process lifecycle, coordinates terminal state. Exposes create/destroy/write/resize operations, maintains Map<PtyId, InternalPtySession>. Uses error unions (Result | Error) instead of throws for type-safe error handling.
2. **Terminal Emulation Layer** — Abstracts VT parsing and terminal state via ITerminalEmulator interface. Implementations: GhosttyVTEmulator (native), ShimEmulator (remote). Key optimization: getDirtyUpdate() returns only changed rows (structural sharing), avoiding full grid on every update.
3. **Context Layer (Solid.js)** — Bridges service layer with reactive UI. TerminalContext manages PTY-to-pane mappings, session-level tracking, subscription cleanup registry. Cache maps for sync access (emulators, scrollStates).
4. **Terminal View Component** — Subscription-driven rendering using version signals. PTY onData → emulator write → subscription callback → setVersion(v+1) → Solid.js reactive update → renderTerminal() reads dirtyUpdate → OpenTUI buffer write.
5. **Input Handler** — Routes keyboard input based on focus mode (TUI vs agent passthrough). Mode-aware encoding for arrow keys (normal vs application mode), Kitty keyboard protocol, paste bracketing.
6. **Lifecycle Manager** — Exit handlers, cleanup stack (LIFO order), agent status tracking (starting → running → stopped). Resource cleanup using AsyncDisposableStack pattern from openmux.

**Data flow pipeline:**
PTY stdout → zig-pty onData() → emulator.write() → VT parsing → grid state update → emulator.onUpdate() → subscribers notified → setVersion(v+1) → Solid.js re-render → getDirtyUpdate() → OpenTUI buffer.

### Critical Pitfalls

Extracted from openmux documented issues and Unix PTY management patterns.

1. **PTY File Descriptor Leaks** — PTY masters not closed when agents removed, leading to "too many open files" after ~100-200 agents. Prevention: Use AsyncDisposableStack for resource cleanup, centralized PTY registry, validate cleanup in tests (check FD count before/after). Detection: Growing `/proc/self/fd` count, "EMFILE" errors.

2. **Zombie Process Accumulation** — Child processes not reaped when PTY exits, grandchildren orphaned. Prevention: Kill entire process group (negative PID), not just PTY master. Register SIGCHLD handler to reap zombies. Use `setsid: true` to create session leaders. Detection: Growing `<defunct>` count, stale docker containers persist.

3. **Terminal Resize Race Conditions** — SIGWINCH races with PTY reads, corrupting emulator state. Cursor positioned incorrectly, text wraps at wrong column. Prevention: Debounce resize events (16ms), synchronize emulator + PTY resize atomically (disable updates → resize emulator → resize PTY → enable updates). Detection: Visual corruption, layout breaks on window resize.

4. **Input Routing Conflicts** — TUI shortcuts intercept input meant for agents (e.g., Ctrl+K opens palette instead of clearing line in vim). Prevention: Explicit focus mode (TUI vs agent), visual indicator, mode toggle keybinding (Ctrl+A / Escape). Whitelist TUI shortcuts, default to PTY passthrough. Detection: Users report "can't use vim in agents", arrow keys don't work in interactive prompts.

5. **Terminal Emulator Buffer Overflow** — Agent output faster than TUI can render (npm install verbose), buffer grows unbounded until OOM. Prevention: Limit scrollback (10k lines), yield to event loop every N chunks, archive overflow to disk. Detection: Memory spikes, TUI becomes sluggish, event loop lag >500ms.

## Implications for Roadmap

Based on research, the roadmap should follow a bottom-up dependency order: native layer → service layer → context layer → UI components → lifecycle management. Each phase addresses specific features and avoids documented pitfalls.

### Phase 1: Native PTY Integration
**Rationale:** Foundation layer must be solid before building higher layers. PTY spawning is the core dependency for all agent execution features.
**Delivers:** Ability to spawn PTY processes, read/write I/O, basic lifecycle (spawn → exit).
**Addresses:**
- PTY-based agent execution (table stakes)
- Process cleanup on exit (table stakes)
**Avoids:**
- File descriptor leaks — implement AsyncDisposableStack from day one
- Zombie processes — kill process groups, not just PTY masters
**Stack elements:** zig-pty (or node-pty fallback), build scripts for native compilation
**Validation:** Can spawn shell, write input, read output, exit handler fires, no FD leaks

### Phase 2: Terminal Emulation
**Rationale:** Before building UI, need terminal state layer to parse PTY output. VT parsing is complex, use battle-tested library.
**Delivers:** Parse VT sequences, maintain screen buffer, cursor position, colors, scrollback.
**Addresses:**
- Terminal rendering (table stakes)
- Terminal scrollback (differentiator)
**Avoids:**
- ANSI escape sequence bugs — use libghostty-vt, not custom parser
- Buffer overflow — implement scrollback limits early
**Stack elements:** libghostty-vt wrapper, ITerminalEmulator interface
**Architecture component:** Terminal Emulation Layer
**Validation:** Correctly renders `ls --color`, vim navigation, alternate screen, scrollback accessible

### Phase 3: Context Layer Integration
**Rationale:** Bridge service layer with Solid.js reactivity. Required before UI components can consume PTY data.
**Delivers:** TerminalContext provider, PTY-to-pane mappings, subscription management with cleanup.
**Addresses:**
- Multiple concurrent agents (table stakes)
- Cross-repository agent overview (differentiator, aggregate view pattern from openmux)
**Avoids:**
- Subscription leaks — centralized cleanup registry
**Architecture component:** Context Layer (Solid.js)
**Dependencies:** Phase 1, 2 complete + existing SessionContext
**Validation:** Create PTY from UI action, mappings update correctly, cleanup verified, session switch preserves PTY references

### Phase 4: Terminal View Rendering
**Rationale:** With PTY + emulator + context in place, can now render to TUI.
**Delivers:** TerminalView component, subscription-driven updates, dirty-row rendering optimization.
**Addresses:**
- Terminal rendering (table stakes, visual completion)
- Activity indicators (differentiator)
**Avoids:**
- Full-screen redraws — use getDirtyUpdate() pattern
**Architecture component:** Terminal View Component
**Dependencies:** Phase 1-3 complete + OpenTUI primitives
**Validation:** Terminal output renders correctly, smooth updates (no flicker), scrolling works, multiple panes independent

### Phase 5: Input Forwarding
**Rationale:** After rendering works, enable user interaction with agents.
**Delivers:** Keyboard input routing, focus modes, mode-aware encoding (arrow keys, Kitty protocol).
**Addresses:**
- Input forwarding to focused agent (table stakes)
**Avoids:**
- Input routing conflicts — implement focus modes from the start
**Architecture component:** Input Handler
**Dependencies:** Phase 4 complete + existing KeyboardContext
**Validation:** Typing works in shell, arrow keys work in vim (application mode), paste works, Ctrl+C/D work

### Phase 6: Lifecycle Management
**Rationale:** With core execution working, polish lifecycle edge cases.
**Delivers:** Exit handlers, cleanup stack, agent status tracking (running/stopped/error), concurrent agent support.
**Addresses:**
- Agent status visibility (table stakes)
- Process cleanup on exit (table stakes)
- Auto-spawn on creation (differentiator)
**Avoids:**
- Zombie processes — verify process group cleanup
- Crash orphans — register cleanup on SIGINT/SIGTERM/uncaughtException
**Architecture component:** Lifecycle Manager
**Dependencies:** All previous phases complete
**Validation:** PTY exit cleans up resources, pane closes on exit, status indicators update, multiple agents run without interference

### Phase 7: Terminal Resize
**Rationale:** Can be built independently after rendering works. Not blocking for core functionality.
**Delivers:** Dimension detection, resize propagation, PTY resize calls, emulator resize, layout recalculation.
**Addresses:**
- Terminal resize handling (table stakes)
**Avoids:**
- Resize race conditions — debounce, synchronize emulator + PTY atomically
**Dependencies:** Phase 4 complete (rendering)
**Validation:** Resizing terminal updates all panes, no broken rendering, PTYs receive correct SIGWINCH

### Phase Ordering Rationale

- **Bottom-up dependencies:** Can't render terminal without emulator, can't use emulator without PTY, can't integrate with UI without context layer. This order avoids rework.
- **Pitfall avoidance built-in:** Each phase implements cleanup/resource management patterns from the start (Phase 1), not retrofitted later. Openmux shows that cleanup is hardest to add after the fact.
- **Incremental validation:** Each phase has clear validation criteria. Can test PTY spawning without building UI, test emulator parsing without PTY integration.
- **Defer complexity:** Split panes, detach/reattach deferred to v2 because they require major architectural additions (layout management, shim process). Focus v1 on solid core execution.

### Research Flags

**Phases likely needing deeper research during planning:**
- **Phase 1 (Native PTY):** Zig build toolchain setup, cross-platform compilation, FFI wrapper generation. Reference implementation exists but needs extraction and adaptation.
- **Phase 2 (Terminal Emulation):** libghostty-vt FFI bindings, understanding dirty-state optimization, scrollback archiving patterns. Complex integration, reference code is dense.

**Phases with standard patterns (skip research-phase):**
- **Phase 3 (Context Layer):** Standard Solid.js context patterns, Map-based caching. Well-documented in Solid.js docs.
- **Phase 5 (Input Forwarding):** Keyboard event handling, well-understood in OpenTUI.
- **Phase 6 (Lifecycle Management):** Unix process management, signal handling. Standard patterns.
- **Phase 7 (Terminal Resize):** SIGWINCH handling, debouncing. Straightforward implementation.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Directly verified in openmux reference codebase. zig-pty + libghostty-vt proven on Bun + Solid.js + @opentui stack. Version compatibility confirmed. |
| Features | HIGH | Table stakes derived from terminal multiplexer patterns (tmux/zellij) + openmux architecture. Differentiators validated in reference implementation. |
| Architecture | HIGH | Component boundaries extracted from working openmux codebase. Data flow patterns traced through source code. Solid.js integration patterns documented in contexts. |
| Pitfalls | MEDIUM | Critical pitfalls documented in openmux (FD leaks, bun-pty smearing). Unix PTY pitfalls based on training data + reference code analysis. Specific to Chofer context inferred from patterns. |

**Overall confidence:** HIGH

All research areas have authoritative sources (openmux reference implementation for stack/architecture/features, documented issues for pitfalls). No areas rely solely on inference or training data. Reference codebase uses identical base stack, making patterns directly transferable.

### Gaps to Address

Research was comprehensive, but some areas need validation during implementation:

- **Native library extraction complexity:** openmux native code is tightly coupled to its architecture. Extracting zig-pty and libghostty-vt wrappers will require adapting build scripts, FFI bindings, and TypeScript wrappers. Risk: Medium. Mitigation: Allocate extra time in Phase 1 for extraction and testing.
- **Scrollback archiving strategy:** openmux has disk-based archiving, but implementation details are complex. Need to decide: in-memory only (v1), hybrid, or full disk archiving. Risk: Low (can defer to v2). Mitigation: Start with in-memory scrollback limit (10k lines), add archiving later if needed.
- **Terminal resize timing:** Exact debounce interval (16ms? 100ms?) and synchronization approach need tuning based on Chofer's layout complexity. Risk: Low. Mitigation: Start with openmux's values, adjust based on testing.
- **Multi-agent concurrency model:** Research assumes one agent per session worktree (agents share worktree, user coordinates git operations). Alternative: each agent gets own worktree (safer, more disk). Risk: Low (architectural decision, not technical). Mitigation: Validate assumption with users during Phase 3.

**No blocking gaps identified.** All core patterns have proven implementations in reference codebase.

## Sources

### Primary (HIGH confidence)
- **openmux reference codebase** (`/Users/teovillanueva/chofer/references/openmux/`) — Production terminal multiplexer with identical stack (Bun 1.1.15, Solid.js 1.9.12, @opentui 0.1.99)
  - `CLAUDE.md` — Architecture overview, component boundaries
  - `native/zig-pty/` — PTY spawning implementation (Zig + Bun FFI)
  - `native/zig-ghostty-wrapper/` — VT emulator wrapper (Zig + Ghostty)
  - `src/terminal/ghostty-vt/` — TypeScript integration layer
  - `src/contexts/TerminalContext.tsx` — Solid.js context patterns
  - `src/effect/services/pty/` — Service layer API and implementation
  - `src/components/TerminalView.tsx` — Rendering integration
  - `docs/development/bun-pty-smearing-issue.md` — Documented pitfall (animation smearing)
  - `docs/architecture/background-sessions.md` — Process management patterns
- **Chofer project context** (`.planning/PROJECT.md`, `.planning/codebase/`) — Current architecture, requirements, constraints

### Secondary (MEDIUM confidence)
- **Terminal multiplexer patterns** (tmux, zellij) — Feature expectations (table stakes), PTY lifecycle patterns. Based on training data, widely documented practices.
- **Unix process management** — Zombie reaping, process groups, signal handling. Standard Unix patterns, validated against openmux cleanup code.

### Tertiary (LOW confidence)
- **Conductor.build comparison** — Limited public information, inferred from general AI agent manager category.
- **Codex CLI current status** — OpenAI product may have changed since training cutoff (Jan 2025).

---
*Research completed: 2026-04-15*
*Ready for roadmap: yes*
