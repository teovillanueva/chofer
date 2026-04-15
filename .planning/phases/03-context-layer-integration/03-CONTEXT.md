# Phase 3: Context Layer Integration - Context

**Gathered:** 2026-04-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Bridge terminal emulator instances into Solid.js reactive context so UI components can subscribe to per-agent terminal state. This phase delivers the reactive plumbing between the emulator engine (Phase 2) and the terminal renderer (Phase 4). No rendering, no input forwarding — just making emulator state accessible and reactive.

</domain>

<decisions>
## Implementation Decisions

### Scroll position persistence
- Scroll position is remembered per agent when switching between agent tabs
- Switching back to an agent shows it at the same scroll position (like browser tabs)
- This means scroll state must live in the context layer, not in the rendering component

### Claude's Discretion
- Reactive state shape: new TerminalContext vs extending SessionContext vs hybrid approach
- Update subscription model: how to bridge emulator onUpdate (high-frequency) into Solid reactivity (throttle, batch, requestAnimationFrame, etc.)
- Data access pattern: push (pre-compute state on update) vs pull (lazy getDirtyUpdate on demand)
- Internal module structure and file organization for the context layer
- How to handle emulator state for agents that haven't been viewed yet (lazy init vs eager)
- Memory management strategy for terminal state across many agents

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/contexts/SessionContext.tsx`: Established Solid.js context pattern with `createStore` + `produce`, manages agents/sessions/repos
- `src/services/emulator.ts`: `getAgentEmulator(agentId)` returns `ITerminalEmulator` — the access point for terminal state
- `src/terminal/emulator-interface.ts`: `ITerminalEmulator` v1 interface with `onUpdate()`, `getDirtyUpdate()`, `getTerminalState()`, `getScrollbackLine()`
- `src/terminal/types.ts`: `TerminalState`, `DirtyTerminalUpdate`, `TerminalScrollState`, `TerminalCell` — all the data types for terminal state
- `references/openmux/src/contexts/TerminalContext.tsx`: Reference implementation of terminal context wiring in Solid.js

### Established Patterns
- Solid.js `createStore` + `produce` for state management (SessionContext)
- Service modules in `src/services/` consumed by contexts
- `onUpdate()` callback pattern on ITerminalEmulator — fires after each write completes
- Agent lifecycle: spawn → running → stopped/error, managed by SessionContext
- PTY onExit handler in SessionContext updates reactive state

### Integration Points
- `SessionContext.addAgent()` — after PTY spawn, emulator already exists via `createAgentEmulator()`
- `getAgentEmulator(agentId)` — bridge point to get emulator from service layer into context
- `ITerminalEmulator.onUpdate()` — subscribe to terminal changes, drive reactive updates
- `ITerminalEmulator.getDirtyUpdate(scrollState)` — incremental terminal state for renderer
- `ITerminalEmulator.getTerminalState()` — full terminal state for initial render
- `ptyService.killAgent()` / emulator disposal — cleanup on agent removal
- Phase 4 renderer will consume whatever reactive API this phase exposes

</code_context>

<specifics>
## Specific Ideas

No specific requirements — this is infrastructure plumbing. The key user-visible behavior is that scroll position persists per agent when switching tabs. Everything else is technical wiring that enables Phase 4 rendering.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 03-context-layer-integration*
*Context gathered: 2026-04-15*
