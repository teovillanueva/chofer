import {
  createContext,
  useContext,
  onCleanup,
  type ParentProps,
} from 'solid-js';
import { createSignal } from 'solid-js';
import type { ITerminalEmulator } from '../terminal/emulator-interface';
import type { TerminalScrollState } from '../terminal/types';
import { getAgentEmulator } from '../services/emulator';
import type { HookAgentState } from '../services/status-watcher';
import { watchAgent as swWatchAgent, unwatchAgent as swUnwatchAgent, viewAgent as swViewAgent } from '../services/status-watcher';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AgentTerminalState {
  emulator: ITerminalEmulator;
  scrollState: TerminalScrollState;
  unsubscribe: (() => void) | null;
}

export interface TerminalManager {
  getAgentVersion(agentId: string): number;
  getEmulator(agentId: string): ITerminalEmulator | null;
  getScrollState(agentId: string): TerminalScrollState;
  setScrollOffset(agentId: string, offset: number): void;
  scrollToBottom(agentId: string): void;
  scrollBy(agentId: string, delta: number): void;
  registerAgent(agentId: string): void;
  unregisterAgent(agentId: string): void;
  getHookState(agentId: string): HookAgentState;
  dispose(): void;
}

export interface TerminalContextValue {
  getAgentVersion(agentId: string): number;
  getEmulator(agentId: string): ITerminalEmulator | null;
  getScrollState(agentId: string): TerminalScrollState;
  setScrollOffset(agentId: string, offset: number): void;
  scrollToBottom(agentId: string): void;
  scrollBy(agentId: string, delta: number): void;
  registerAgent(agentId: string): void;
  unregisterAgent(agentId: string): void;
  getHookState(agentId: string): HookAgentState;
}

// ---------------------------------------------------------------------------
// createTerminalManager -- testable core logic (no Solid context needed)
// ---------------------------------------------------------------------------

const DEFAULT_SCROLL_STATE: TerminalScrollState = {
  viewportOffset: 0,
  scrollbackLength: 0,
  isAtBottom: true,
};

export function createTerminalManager(
  getEmulatorFn: (agentId: string) => ITerminalEmulator | undefined,
): TerminalManager {
  const agentStates = new Map<string, AgentTerminalState>();
  const [agentVersions, setAgentVersions] = createSignal<Record<string, number>>({});
  const [hookStates, setHookStates] = createSignal<Record<string, HookAgentState>>({});

  function bumpVersion(agentId: string): void {
    setAgentVersions((prev) => ({
      ...prev,
      [agentId]: ((prev[agentId] as number | undefined) ?? 0) + 1,
    }));
  }

  function registerAgent(agentId: string): void {
    // If already registered, skip
    if (agentStates.has(agentId)) return;

    const emulator = getEmulatorFn(agentId);
    if (!emulator || emulator.isDisposed) return;

    let renderPending = false;
    let mounted = true;

    const unsub = emulator.onUpdate(() => {
      if (!mounted) return;
      const state = agentStates.get(agentId);
      if (state) {
        state.scrollState.scrollbackLength = emulator.getScrollbackLength();
        if (state.scrollState.isAtBottom) {
          state.scrollState.viewportOffset = 0;
        }
      }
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

    const unsubscribe = () => {
      mounted = false;
      unsub();
    };

    agentStates.set(agentId, {
      emulator,
      scrollState: {
        viewportOffset: 0,
        scrollbackLength: emulator.getScrollbackLength(),
        isAtBottom: true,
      },
      unsubscribe,
    });

    // Wire status-watcher hook state
    swWatchAgent(agentId, (state) => {
      setHookStates((prev) => ({ ...prev, [agentId]: state }));
    });
  }

  function unregisterAgent(agentId: string): void {
    const state = agentStates.get(agentId);
    if (!state) return;

    state.unsubscribe?.();
    agentStates.delete(agentId);

    // Clean up version entry
    setAgentVersions((prev) => {
      const next = { ...prev };
      delete next[agentId];
      return next;
    });

    // Clean up hook state
    swUnwatchAgent(agentId);
    setHookStates((prev) => {
      const next = { ...prev };
      delete next[agentId];
      return next;
    });
  }

  function getEmulator(agentId: string): ITerminalEmulator | null {
    const state = agentStates.get(agentId);
    if (!state) return null;
    if (state.emulator.isDisposed) return null;
    return state.emulator;
  }

  function getScrollState(agentId: string): TerminalScrollState {
    const state = agentStates.get(agentId);
    if (!state) return { ...DEFAULT_SCROLL_STATE };
    return state.scrollState;
  }

  function setScrollOffset(agentId: string, offset: number): void {
    const state = agentStates.get(agentId);
    if (!state) return;

    const maxOffset = state.scrollState.scrollbackLength;
    const clamped = Math.max(0, Math.min(offset, maxOffset));
    state.scrollState.viewportOffset = clamped;
    state.scrollState.isAtBottom = clamped === 0;
    bumpVersion(agentId);
  }

  function scrollToBottom(agentId: string): void {
    const state = agentStates.get(agentId);
    if (!state) return;

    state.scrollState.viewportOffset = 0;
    state.scrollState.isAtBottom = true;
    bumpVersion(agentId);
  }

  function scrollBy(agentId: string, delta: number): void {
    const state = agentStates.get(agentId);
    if (!state) return;

    const newOffset = state.scrollState.viewportOffset + delta;
    setScrollOffset(agentId, newOffset);
  }

  function getAgentVersion(agentId: string): number {
    return (agentVersions()[agentId] as number | undefined) ?? 0;
  }

  function getHookState(agentId: string): HookAgentState {
    return (hookStates()[agentId] as HookAgentState | undefined) ?? "unknown";
  }

  function dispose(): void {
    for (const [agentId] of agentStates) {
      swUnwatchAgent(agentId);
    }
    for (const [, state] of agentStates) {
      state.unsubscribe?.();
    }
    agentStates.clear();
  }

  return {
    getAgentVersion,
    getEmulator,
    getScrollState,
    setScrollOffset,
    scrollToBottom,
    scrollBy,
    registerAgent,
    unregisterAgent,
    getHookState,
    dispose,
  };
}

// ---------------------------------------------------------------------------
// Module-level bridge (for SessionContext integration without circular imports)
// ---------------------------------------------------------------------------

let _registerAgent: ((agentId: string) => void) | null = null;
let _unregisterAgent: ((agentId: string) => void) | null = null;

// Last known content area dimensions (for spawning PTYs at the correct size)
let _contentCols = 80;
let _contentRows = 24;

function setTerminalLifecycle(
  register: (agentId: string) => void,
  unregister: (agentId: string) => void,
): void {
  _registerAgent = register;
  _unregisterAgent = unregister;
}

function clearTerminalLifecycle(): void {
  _registerAgent = null;
  _unregisterAgent = null;
}

/**
 * Clear an agent's hook state when the user focuses/views it.
 * Called from SessionContext.setActiveAgent via module bridge.
 */
export function terminalViewAgent(agentId: string): void {
  swViewAgent(agentId);
}

export function terminalRegisterAgent(agentId: string): void {
  _registerAgent?.(agentId);
}

export function terminalUnregisterAgent(agentId: string): void {
  _unregisterAgent?.(agentId);
}

/**
 * Update the cached content area dimensions.
 * Called from ContentArea's onSizeChange so that PTY spawns use the correct size.
 */
export function setContentDimensions(cols: number, rows: number): void {
  _contentCols = cols;
  _contentRows = rows;
}

/**
 * Get the last known content area dimensions for spawning PTYs.
 */
export function getContentDimensions(): { cols: number; rows: number } {
  return { cols: _contentCols, rows: _contentRows };
}

// ---------------------------------------------------------------------------
// Solid.js Context and Provider
// ---------------------------------------------------------------------------

const TerminalContext = createContext<TerminalContextValue>();

export function TerminalProvider(props: ParentProps) {
  const manager = createTerminalManager(getAgentEmulator);

  // Wire module-level bridge
  setTerminalLifecycle(manager.registerAgent, manager.unregisterAgent);

  onCleanup(() => {
    clearTerminalLifecycle();
    manager.dispose();
  });

  const value: TerminalContextValue = {
    getAgentVersion: manager.getAgentVersion,
    getEmulator: manager.getEmulator,
    getScrollState: manager.getScrollState,
    setScrollOffset: manager.setScrollOffset,
    scrollToBottom: manager.scrollToBottom,
    scrollBy: manager.scrollBy,
    registerAgent: manager.registerAgent,
    unregisterAgent: manager.unregisterAgent,
    getHookState: manager.getHookState,
  };

  return (
    <TerminalContext.Provider value={value}>
      {props.children}
    </TerminalContext.Provider>
  );
}

export function useTerminal(): TerminalContextValue {
  const ctx = useContext(TerminalContext);
  if (!ctx) throw new Error('useTerminal must be used within TerminalProvider');
  return ctx;
}
