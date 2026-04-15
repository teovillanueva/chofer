# Phase 3: Context Layer Integration - Research

**Researched:** 2026-04-15
**Domain:** Solid.js reactive context wiring for terminal emulator state
**Confidence:** HIGH

## Summary

Phase 3 bridges the imperative terminal emulator engine (Phase 2) into Solid.js reactive context so that UI components (Phase 4) can subscribe to per-agent terminal state. The core challenge is managing high-frequency terminal updates (emulator `onUpdate` fires on every PTY data write) through Solid.js reactivity without causing excessive re-renders or GC pressure, while maintaining per-agent scroll position persistence across tab switches.

Chofer's architecture is significantly simpler than the openmux reference: agents are the unit of terminal ownership (not panes), there is no shim/detach system, and sessions contain agents directly. This means the context layer can be a focused `TerminalContext` that manages a `Map<agentId, TerminalAgentState>` with per-agent subscriptions, scroll state, and emulator references. The emulator service (`src/services/emulator.ts`) already provides `getAgentEmulator(agentId)` as the bridge point.

**Primary recommendation:** Create a dedicated `TerminalContext` (separate from `SessionContext`) that subscribes to emulator `onUpdate` callbacks per-agent, coalesces updates via macrotask deferral, and exposes a version-signal per agent to drive Phase 4 rendering. Store scroll state and emulator references in plain Maps (not Solid stores) since terminal data is too large and frequent for store reactivity. Use `createSignal` version counters to bridge imperative updates into Solid's reactive graph.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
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

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope
</user_constraints>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| solid-js | 1.9.9 | Reactive framework (createSignal, createEffect, createContext, onCleanup, batch) | Already in project, provides fine-grained reactivity |
| solid-js/store | 1.9.9 | createStore + produce for structured state | Already used by SessionContext -- but NOT suitable for terminal data (see below) |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| @solid-primitives/scheduled | 1.5.1 | throttle/debounce primitives for Solid.js | If update coalescing via macrotask proves insufficient |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Plain Map for scroll/emulator state | @solid-primitives/map (ReactiveMap) | ReactiveMap adds per-key reactivity but we only need version-signal triggers; plain Map is simpler and avoids unnecessary dependency |
| createSignal version counter | createStore for terminal state | Stores use proxies that add overhead for large, frequently-changing data like terminal cells; version counter is lighter |
| macrotask deferral | @solid-primitives/scheduled throttle | Macrotask (queueMicrotask/setTimeout(0)) naturally coalesces to one update per event loop tick; throttle adds time-based delay that could feel sluggish |

**Installation:**
No new dependencies needed. All required APIs come from `solid-js` which is already installed at 1.9.9.

## Architecture Patterns

### Recommended Project Structure
```
src/
  contexts/
    SessionContext.tsx     # Existing - agents, sessions, repos
    TerminalContext.tsx     # NEW - terminal emulator state per agent
    terminal/              # NEW - extracted helpers (optional, keep inline if small)
      scroll-handlers.ts   # Scroll position management
      index.ts             # Barrel export
  services/
    emulator.ts            # Existing - emulator lifecycle (create/get/dispose)
    pty.ts                 # Existing - PTY spawn/kill
  terminal/
    types.ts               # Existing - TerminalState, TerminalScrollState, etc.
    emulator-interface.ts  # Existing - ITerminalEmulator
```

### Pattern 1: Version-Signal Update Bridge
**What:** Use a `createSignal<number>` version counter per agent to bridge imperative `onUpdate` callbacks into Solid's reactive graph. The emulator callback increments the version; rendering effects depend on the version signal.
**When to use:** Always -- this is how openmux drives terminal re-renders.
**Why:** Terminal data (cell arrays, scroll state) is too large and too frequently updated for Solid store reactivity. Storing terminal cells in a Solid store would create thousands of proxy objects with significant GC pressure. Instead, terminal data lives in plain mutable objects, and a single version signal bump tells the reactive graph "something changed, re-read."

```typescript
// Per-agent terminal state (NOT in a Solid store)
interface AgentTerminalState {
  emulator: ITerminalEmulator;
  scrollState: TerminalScrollState;
  terminalState: TerminalState | null;
  unsubscribe: (() => void) | null;
}

// In TerminalContext:
const agentStates = new Map<string, AgentTerminalState>();
const [agentVersions, setAgentVersions] = createSignal<Record<string, number>>({});

function bumpVersion(agentId: string) {
  setAgentVersions(prev => ({ ...prev, [agentId]: (prev[agentId] ?? 0) + 1 }));
}
```

### Pattern 2: Macrotask Frame Coalescing
**What:** When an emulator fires `onUpdate`, instead of immediately bumping the version signal, defer it to the next macrotask. Multiple `onUpdate` calls within the same event loop tick coalesce into a single render.
**When to use:** Always -- terminal output can fire many `onUpdate` calls per frame when processing large data chunks.
**Why:** The openmux reference uses `deferMacrotask` for exactly this purpose. Without coalescing, a large `cat file.txt` could trigger hundreds of re-renders per second.

```typescript
// Coalesced update handler
function subscribeToAgent(agentId: string) {
  const emulator = getAgentEmulator(agentId);
  if (!emulator) return;

  let renderPending = false;

  const unsub = emulator.onUpdate(() => {
    if (!renderPending) {
      renderPending = true;
      // setTimeout(0) defers to next macrotask -- coalesces multiple writes
      setTimeout(() => {
        renderPending = false;
        bumpVersion(agentId);
      }, 0);
    }
  });

  return unsub;
}
```

### Pattern 3: Pull-Based Terminal Data Access
**What:** The context layer does NOT pre-compute terminal state on every update. Instead, it bumps a version signal, and when the renderer runs, it pulls current state from the emulator via `getDirtyUpdate()` or `getTerminalState()`.
**When to use:** Always -- this avoids wasted computation for agents that are not currently visible.
**Why:** If 5 agents are running but only 1 is visible, pre-computing terminal state for all 5 wastes CPU. The pull model computes state only when a component actually reads it (lazy evaluation). The emulator's `getDirtyUpdate()` is designed for this: it tracks which rows changed since the last call, so only the visible agent's renderer pays the cost.

```typescript
// Context exposes lazy accessors, NOT pre-computed state
const value: TerminalContextValue = {
  getTerminalState: (agentId: string) => {
    const state = agentStates.get(agentId);
    return state?.emulator?.getTerminalState() ?? null;
  },
  getDirtyUpdate: (agentId: string, scrollState: TerminalScrollState) => {
    const state = agentStates.get(agentId);
    return state?.emulator?.getDirtyUpdate(scrollState) ?? null;
  },
  // ...
};
```

### Pattern 4: Scroll State Persistence Per Agent
**What:** Each agent's scroll position is stored in the context layer's `agentStates` Map. When the user switches tabs, the old agent's scroll state is preserved; when they switch back, the renderer reads the saved scroll state and renders at that position.
**When to use:** Always -- this is a locked user decision.
**Why:** If scroll state lived in the rendering component, it would be lost on unmount when switching tabs. Storing it in the context layer (which persists across tab switches) ensures "browser tab" behavior.

```typescript
// Context provides scroll management
getScrollState(agentId: string): TerminalScrollState;
setScrollOffset(agentId: string, offset: number): void;
scrollToBottom(agentId: string): void;
```

### Pattern 5: Subscription Lifecycle Tied to Agent Lifecycle
**What:** Subscribe to emulator `onUpdate` when agent is created (PTY spawns, emulator exists). Unsubscribe and clean up when agent is removed or PTY exits.
**When to use:** Always -- prevents memory leaks and dangling callbacks.
**Why:** The existing SessionContext already handles agent creation (`addAgent`) and removal (`removeAgent`). TerminalContext needs to react to these lifecycle events to set up/tear down emulator subscriptions.

```typescript
// TerminalContext watches SessionContext for agent lifecycle
createEffect(() => {
  const session = sessionCtx.activeSession;
  if (!session) return;

  for (const agent of session.agents) {
    if (agent.status === 'running' && !agentStates.has(agent.id)) {
      setupAgentSubscription(agent.id);
    }
  }

  // Cleanup removed agents
  for (const [agentId] of agentStates) {
    if (!session.agents.find(a => a.id === agentId)) {
      teardownAgentSubscription(agentId);
    }
  }
});
```

### Anti-Patterns to Avoid
- **Storing terminal cells in Solid store:** Solid stores create proxies for all properties. A 80x24 grid = 1,920 cells, each with ~10 properties = ~19,200 proxied values, updated at high frequency. This causes massive GC pressure. Use plain objects + version signals instead.
- **Individual signals per agent property:** Creating separate signals for scroll state, terminal state, cursor, etc. per agent creates a complex dependency graph. A single version signal per agent is cleaner.
- **Synchronous update propagation:** Calling `setVersion` directly inside `onUpdate` without deferral triggers a re-render for every single PTY data chunk. Always coalesce.
- **Eagerly computing state for all agents:** Only the active/visible agent needs its terminal state computed. All others should be lazy.
- **Putting TerminalContext inside SessionContext:** These are separate concerns. SessionContext manages agent/session CRUD; TerminalContext manages terminal rendering state. Mixing them would make SessionContext responsible for high-frequency terminal updates, which is inappropriate.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Macrotask deferral | Custom Promise/microtask chain | `setTimeout(fn, 0)` or `queueMicrotask` | Simple, battle-tested, matches openmux pattern |
| Scroll offset clamping | Manual Math.min/Math.max | Utility function with scrollback bounds | Edge cases with scrollback growth during scroll, alternate screen transitions |
| Version signal management | Complex reactive graph per agent | Single `Record<agentId, number>` signal | Flat structure, easy to read per-agent |
| Emulator cleanup on agent removal | Manual tracking | Leverage existing `disposeAgentEmulator()` from services/emulator.ts | Already handles idempotent dispose, double-dispose safety |

**Key insight:** The emulator service layer (Phase 1-2) already handles the hard parts -- FFI, resource lifecycle, scrollback management. The context layer is purely reactive plumbing: subscribe, coalesce, expose to UI.

## Common Pitfalls

### Pitfall 1: Forgetting to Unsubscribe on Agent Removal
**What goes wrong:** When an agent is removed via `removeAgent()`, if the TerminalContext doesn't unsubscribe from the emulator's `onUpdate`, the callback fires on a disposed emulator, causing use-after-free or null pointer errors in the native layer.
**Why it happens:** The emulator is disposed by `ptyService.killAgent()` -> `disposeAgentEmulator()`, but the `onUpdate` subscription is owned by TerminalContext.
**How to avoid:** TerminalContext must unsubscribe BEFORE the emulator is disposed. Either: (a) TerminalContext does its own cleanup in response to agent removal, or (b) the `onUpdate` callback checks `isDisposed` before accessing the emulator.
**Warning signs:** Crashes or segfaults when removing agents.

### Pitfall 2: Scroll State Lost on Session Switch
**What goes wrong:** User scrolls up in Agent A, switches to a different session, switches back -- Agent A is at the bottom instead of where they scrolled to.
**Why it happens:** If scroll state is stored per-session rather than per-agent, or if the context clears state on session switch.
**How to avoid:** Store scroll state keyed by agentId in a persistent Map that survives session switches. The Map is never cleared for agents that still exist.
**Warning signs:** Scroll position resets when switching sessions.

### Pitfall 3: Race Between Subscription Setup and First Data
**What goes wrong:** Agent spawns, PTY starts outputting data, but the `onUpdate` subscription hasn't been set up yet. First chunk of output is never seen.
**Why it happens:** If subscription setup is async or deferred, there's a window where data flows into the emulator but no subscription catches the update notification.
**How to avoid:** The emulator's `onUpdate` is synchronous. Subscribe immediately after `createAgentEmulator()` in the spawn flow, not asynchronously. Alternatively, always do a full `getTerminalState()` on first render to catch any missed updates.
**Warning signs:** First lines of agent output occasionally missing.

### Pitfall 4: Memory Growth from Never-Cleaned Agent States
**What goes wrong:** Agent states accumulate in the Map forever, even after agents are removed.
**Why it happens:** Forgetting to delete the agent's entry from `agentStates` Map when the agent is removed.
**How to avoid:** When `removeAgent` is called in SessionContext, TerminalContext must also clean up its Map entry. Use a `createEffect` that watches agent lists and reconciles.
**Warning signs:** Memory usage grows over time during long sessions.

### Pitfall 5: Produce Doesn't Work with Map/Set
**What goes wrong:** Attempting to use `produce` from `solid-js/store` with Map or Set values inside the store silently fails -- mutations are not tracked.
**Why it happens:** Solid's `produce` uses Immer-style proxies that only work with plain objects and arrays. Map and Set are explicitly not supported.
**How to avoid:** Don't use Solid stores for terminal state Maps. Use plain `Map` + `createSignal` version counters.
**Warning signs:** UI doesn't update when terminal state changes.

### Pitfall 6: Updating Signals Outside Reactive Owner
**What goes wrong:** Calling `setVersion()` from within a `setTimeout` callback that runs after the component has been unmounted triggers a Solid warning and potential stale state.
**Why it happens:** The macrotask deferral callback fires after the component is cleaned up.
**How to avoid:** Track a `mounted` flag. Set it to `false` in `onCleanup`. Check it before updating any signals in deferred callbacks. This is exactly what openmux does.
**Warning signs:** Console warnings about signal updates outside reactive scope.

## Code Examples

Verified patterns from official sources and the openmux reference.

### TerminalContext Shape
```typescript
// Source: adapted from openmux TerminalContext + Chofer's simpler architecture
import { createContext, useContext, createSignal, createEffect, onCleanup, batch, type ParentProps } from 'solid-js';
import type { ITerminalEmulator, TerminalScrollState, TerminalState, DirtyTerminalUpdate } from '../terminal';
import { getAgentEmulator } from '../services/emulator';

export interface TerminalContextValue {
  /** Get the version counter for an agent (triggers reactivity) */
  getAgentVersion(agentId: string): number;
  /** Get emulator instance for an agent (synchronous, for rendering) */
  getEmulator(agentId: string): ITerminalEmulator | null;
  /** Get persisted scroll state for an agent */
  getScrollState(agentId: string): TerminalScrollState;
  /** Update scroll offset for an agent */
  setScrollOffset(agentId: string, offset: number): void;
  /** Scroll to bottom (live content) */
  scrollToBottom(agentId: string): void;
  /** Scroll by delta lines */
  scrollBy(agentId: string, delta: number): void;
  /** Register an agent for terminal tracking (called after PTY spawn) */
  registerAgent(agentId: string): void;
  /** Unregister an agent (called before agent removal) */
  unregisterAgent(agentId: string): void;
}
```

### Macrotask Coalescing (from openmux)
```typescript
// Source: references/openmux/src/components/terminal-view/unified-subscription.ts
let renderRequested = false;

const requestRenderFrame = () => {
  if (!renderRequested && mounted) {
    renderRequested = true;
    setTimeout(() => {  // deferMacrotask in openmux
      if (mounted) {
        renderRequested = false;
        setVersion((v) => v + 1);
      }
    }, 0);
  }
};
```

### Scroll State Management
```typescript
// Source: adapted from references/openmux/src/contexts/terminal/scroll-handlers.ts
const DEFAULT_SCROLL_STATE: TerminalScrollState = {
  viewportOffset: 0,
  scrollbackLength: 0,
  isAtBottom: true,
};

function clampScrollOffset(offset: number, scrollbackLength: number): number {
  return Math.max(0, Math.min(offset, scrollbackLength));
}

function scrollBy(agentId: string, delta: number): void {
  const state = agentStates.get(agentId);
  if (!state) return;
  const newOffset = clampScrollOffset(
    state.scrollState.viewportOffset + delta,
    state.scrollState.scrollbackLength
  );
  state.scrollState = {
    ...state.scrollState,
    viewportOffset: newOffset,
    isAtBottom: newOffset === 0,
  };
  bumpVersion(agentId);
}
```

### Cleanup Pattern
```typescript
// Source: adapted from openmux onCleanup patterns
function setupAgentSubscription(agentId: string): void {
  const emulator = getAgentEmulator(agentId);
  if (!emulator || emulator.isDisposed) return;

  let mounted = true;
  let renderPending = false;

  const unsub = emulator.onUpdate(() => {
    if (!mounted) return;
    if (!renderPending) {
      renderPending = true;
      setTimeout(() => {
        if (mounted) {
          renderPending = false;
          bumpVersion(agentId);
        }
      }, 0);
    }
  });

  agentStates.set(agentId, {
    emulator,
    scrollState: { viewportOffset: 0, scrollbackLength: 0, isAtBottom: true },
    terminalState: null,
    unsubscribe: () => {
      mounted = false;
      unsub();
    },
  });
}

function teardownAgentSubscription(agentId: string): void {
  const state = agentStates.get(agentId);
  if (state) {
    state.unsubscribe?.();
    agentStates.delete(agentId);
  }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Store all terminal data in Solid store | Version signals + plain mutable state | openmux evolved to this | 10x less GC pressure for terminal rendering |
| Per-frame throttle (requestAnimationFrame) | Macrotask coalescing (setTimeout 0) | openmux current pattern | Natural batching per event loop tick, no artificial delay |
| Push-based (pre-compute on every update) | Pull-based (lazy getDirtyUpdate on render) | openmux current pattern | Invisible agents don't waste CPU |
| Single monolithic context for everything | Separate SessionContext + TerminalContext | Architecture best practice | Clean separation of concerns, different update frequencies |

**Deprecated/outdated:**
- Using Solid `createStore` with `produce` for high-frequency terminal cell data (causes proxy overhead)
- Using `createRenderEffect` for terminal updates (runs synchronously, blocks rendering)

## Design Decisions (Claude's Discretion Recommendations)

### 1. Separate TerminalContext (Recommended)
**Recommendation:** Create a new `TerminalContext` rather than extending `SessionContext`.
**Rationale:** SessionContext handles CRUD operations (low frequency). TerminalContext handles terminal updates (high frequency, up to 60+ times/sec). Mixing them would cause SessionContext consumers (Sidebar, TabBar, StatusBar) to re-evaluate on every terminal update. A separate context isolates the blast radius of terminal updates to only the components that need terminal data (ContentArea/TerminalView).

### 2. Macrotask Coalescing (Recommended)
**Recommendation:** Use `setTimeout(fn, 0)` for update coalescing, not throttle or requestAnimationFrame.
**Rationale:** This is the proven openmux pattern. It naturally coalesces all updates within a single event loop tick into one render. `requestAnimationFrame` is browser-specific (not available in TUI context). Time-based throttle adds artificial latency.

### 3. Pull-Based Data Access (Recommended)
**Recommendation:** Context exposes version signals and emulator references. Rendering components pull `getDirtyUpdate()` on demand.
**Rationale:** With 5 agents running, only 1 is visible. Pre-computing state for all 5 wastes CPU. The emulator tracks dirty rows internally, so `getDirtyUpdate()` is efficient. The version signal tells the renderer "something changed," and the renderer decides what to read.

### 4. Eager Subscription, Lazy Rendering (Recommended)
**Recommendation:** Subscribe to `onUpdate` immediately when agent spawns (eager). But don't compute terminal state until the agent is actually viewed (lazy).
**Rationale:** We need the version signal to bump even for invisible agents (for activity indicators in Phase 4). But we don't need the full terminal state until rendering. The subscription is cheap (just a callback); the expensive part is `getDirtyUpdate()` which only the renderer calls.

### 5. Memory Management via Lifecycle (Recommended)
**Recommendation:** Agent terminal state lives exactly as long as the agent exists. When an agent is removed, its entry is deleted from the Map. No LRU cache, no eviction -- agents are the lifecycle boundary.
**Rationale:** With the 10,000 line scrollback limit per agent (already decided in Phase 2), each agent's memory footprint is bounded. The typical number of agents is small (1-10). No need for complex memory management.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | bun:test (built into Bun runtime) |
| Config file | none (Bun uses defaults) |
| Quick run command | `bun test src/contexts/` |
| Full suite command | `bun test` |

### Phase Requirements -> Test Map

This phase has no direct requirement IDs mapped. However, the success criteria from the phase definition map to testable behaviors:

| Criterion | Behavior | Test Type | Automated Command | File Exists? |
|-----------|----------|-----------|-------------------|-------------|
| SC-01 | Multiple agents in same session have accessible PTY state | unit | `bun test src/contexts/terminal/ -t "multiple agents"` | Wave 0 |
| SC-02 | Session switch preserves agent PTY references | unit | `bun test src/contexts/terminal/ -t "session switch"` | Wave 0 |
| SC-03 | Agent deletion cleans up PTY subscription without leaks | unit | `bun test src/contexts/terminal/ -t "cleanup"` | Wave 0 |
| SC-04 | Agent PTY state accessible via TerminalContext | unit | `bun test src/contexts/terminal/ -t "context access"` | Wave 0 |
| SCROLL | Scroll position persists per agent across tab switches | unit | `bun test src/contexts/terminal/ -t "scroll persist"` | Wave 0 |

### Sampling Rate
- **Per task commit:** `bun test src/contexts/`
- **Per wave merge:** `bun test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/contexts/__tests__/TerminalContext.test.ts` -- unit tests for TerminalContext
- [ ] Test utilities: mock ITerminalEmulator for testing without native FFI

Note: Testing TerminalContext in isolation requires a mock `ITerminalEmulator` since the real implementation uses native FFI (libghostty-vt). The mock should implement `onUpdate`, `getDirtyUpdate`, `getTerminalState`, `getScrollbackLength`, `isDisposed`, and `dispose`.

## Open Questions

1. **How should TerminalContext interact with SessionContext for agent lifecycle?**
   - What we know: SessionContext creates/removes agents. TerminalContext needs to know when agents are created/removed to set up/tear down subscriptions.
   - What's unclear: Should TerminalContext watch SessionContext reactively (createEffect), or should SessionContext explicitly call TerminalContext methods?
   - Recommendation: Use `registerAgent`/`unregisterAgent` methods called explicitly from SessionContext's `addAgent`/`removeAgent`. This is more explicit and avoids reactive timing issues. TerminalContext provides the methods; SessionContext calls them at the right lifecycle points.

2. **Should the version signal be per-agent or global?**
   - What we know: Per-agent is more fine-grained (only the viewed agent's renderer re-runs). Global is simpler.
   - What's unclear: Whether Solid.js effect granularity justifies per-agent signals at this scale.
   - Recommendation: Use a single `Record<string, number>` signal. This is still fine-grained enough because the renderer accesses `versions[agentId]`, and Solid tracks property access on the record. But a simpler alternative is per-agent signals in the Map, accessed via a getter on the context.

3. **Context provider placement in component tree**
   - What we know: App currently has `SessionProvider > CommandProvider > AppLayout`. TerminalProvider needs access to SessionContext.
   - What's unclear: Exact nesting order.
   - Recommendation: `SessionProvider > TerminalProvider > CommandProvider > AppLayout`. TerminalProvider wraps inside SessionProvider (needs useSession) and outside CommandProvider (commands may need terminal access later).

## Sources

### Primary (HIGH confidence)
- **Chofer codebase:** `src/contexts/SessionContext.tsx`, `src/services/emulator.ts`, `src/services/pty.ts`, `src/terminal/emulator-interface.ts`, `src/terminal/types.ts` -- direct code inspection
- **Openmux reference:** `references/openmux/src/contexts/TerminalContext.tsx`, `references/openmux/src/components/terminal-view/unified-subscription.ts`, `references/openmux/src/hooks/usePtySubscription.ts`, `references/openmux/src/contexts/terminal/scroll-handlers.ts` -- proven patterns in production
- [Solid.js Stores docs](https://docs.solidjs.com/concepts/stores) -- confirmed produce only works with objects/arrays, not Map/Set
- [Solid.js produce docs](https://docs.solidjs.com/reference/store-utilities/produce) -- batching behavior confirmed
- [Solid.js batch docs](https://docs.solidjs.com/reference/reactive-utilities/batch) -- automatic batching inside store setters confirmed
- [Solid.js onCleanup docs](https://docs.solidjs.com/reference/lifecycle/on-cleanup) -- cleanup runs on unmount and scope re-execution

### Secondary (MEDIUM confidence)
- [Solid.js createContext docs](https://docs.solidjs.com/reference/component-apis/create-context) -- standard context pattern
- [@solid-primitives/scheduled](https://primitives.solidjs.community/package/scheduled/) -- throttle/debounce for Solid.js (not needed but documented as fallback)
- [@solid-primitives/map](https://primitives.solidjs.community/package/map/) -- ReactiveMap API (decided against, but documented as alternative)

### Tertiary (LOW confidence)
- None -- all findings verified against codebase and official docs

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- using only solid-js which is already in the project, patterns verified against openmux reference
- Architecture: HIGH -- directly adapted from openmux's proven TerminalContext pattern, simplified for Chofer's agent-based model
- Pitfalls: HIGH -- observed in openmux codebase (cleanup patterns, disposed checks, mounted flags are all present in reference code)

**Research date:** 2026-04-15
**Valid until:** 2026-05-15 (stable -- solid-js 1.9.x is mature, patterns are framework-agnostic)
