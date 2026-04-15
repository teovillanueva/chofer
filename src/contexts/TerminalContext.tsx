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

  function dispose(): void {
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
    dispose,
  };
}

// ---------------------------------------------------------------------------
// Module-level bridge (for SessionContext integration without circular imports)
// ---------------------------------------------------------------------------

let _registerAgent: ((agentId: string) => void) | null = null;
let _unregisterAgent: ((agentId: string) => void) | null = null;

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

export function terminalRegisterAgent(agentId: string): void {
  _registerAgent?.(agentId);
}

export function terminalUnregisterAgent(agentId: string): void {
  _unregisterAgent?.(agentId);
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
