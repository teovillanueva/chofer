/**
 * Agent status watcher.
 *
 * Detects agent state changes from PTY output:
 *
 * 1. OSC 777 (Claude hooks): \033]777;notify;chofer://agent;{"event":"..."}\007
 * 2. OSC 0 title (Codex):    spinner char in title → thinking, else → waiting
 *
 * The Codex `notify` script also emits OSC 777 events for turn completion.
 */

import { logger } from "./logger";
import type { AgentCommand } from "./types";

export type AgentStatusEvent = "prompt_submit" | "stop" | "idle_prompt";
export type HookAgentState = "thinking" | "waiting" | "done" | "unknown";

type StateCallback = (state: HookAgentState) => void;

const watchers = new Map<string, StateCallback>();
const lastKnown = new Map<string, HookAgentState>();

/** Spinner characters used by Codex in OSC 0 window title */
const CODEX_SPINNERS = new Set(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]);

function hasOsc9Notification(data: string): boolean {
  return /\x1b\]9;[^\x07\x1b]*(?:\x07|\x1b\\)/.test(data);
}

/**
 * Parse an OSC 777 chofer agent event from raw PTY data.
 * Returns the event type if found, null otherwise.
 */
export function parseOsc777(data: string): AgentStatusEvent | null {
  const marker = "chofer://agent;";
  const idx = data.indexOf(marker);
  if (idx === -1) return null;

  const jsonStart = idx + marker.length;
  // Find the terminator: BEL (\x07) or ST (\x1b\\)
  let jsonEnd = data.indexOf("\x07", jsonStart);
  if (jsonEnd === -1) {
    jsonEnd = data.indexOf("\x1b\\", jsonStart);
  }
  if (jsonEnd === -1) return null;

  const jsonStr = data.slice(jsonStart, jsonEnd);
  try {
    const parsed = JSON.parse(jsonStr) as { event?: string };
    const event = parsed.event;
    if (event === "prompt_submit" || event === "stop" || event === "idle_prompt") {
      return event;
    }
  } catch {
    // Malformed JSON — ignore
  }
  return null;
}

/**
 * Map an OSC 777 event to a hook agent state.
 */
export function eventToHookState(event: AgentStatusEvent): HookAgentState {
  switch (event) {
    case "prompt_submit":
      return "thinking";
    case "stop":
      return "done";
    case "idle_prompt":
      return "waiting";
  }
}

/** Transition to a new state if different from current, and notify watcher. */
function transitionState(agentId: string, newState: HookAgentState): void {
  const prev = lastKnown.get(agentId);
  if (newState === prev) return;
  lastKnown.set(agentId, newState);
  watchers.get(agentId)?.(newState);
  logger.debug({ agentId, prev, newState }, "Agent status changed");
}

/**
 * Feed raw PTY data for an agent. Parses status signals and fires callbacks.
 * Called from pty.onData before emulator.write.
 */
export function feedData(agentId: string, data: string, command?: AgentCommand): void {
  // 1. Try OSC 777 first (works for both Claude hooks and Codex notify script)
  const event = parseOsc777(data);
  if (event) {
    logger.debug({ agentId, event, command }, "OSC 777 agent event");
    transitionState(agentId, eventToHookState(event));
    return;
  }

  // 2. For Codex: parse OSC 0 window title to detect thinking (spinner in title)
  if (command === "codex") {
    if (hasOsc9Notification(data)) {
      transitionState(agentId, "done");
      return;
    }

    const titleMatch = data.match(/\x1b\]0;([^\x07\x1b]*?)(?:\x07|\x1b\\)/);
    if (titleMatch?.[1] !== undefined) {
      const title = titleMatch[1];
      // Codex puts a spinner char as the first char when processing
      const firstChar = [...title][0];
      if (firstChar && CODEX_SPINNERS.has(firstChar)) {
        transitionState(agentId, "thinking");
      }
      // Don't transition away from thinking on title alone —
      // let the notify script (OSC 777 idle_prompt) handle that transition
    }
  }
}

/**
 * Register a callback for an agent's hook state changes.
 */
export function watchAgent(agentId: string, callback: StateCallback): void {
  watchers.set(agentId, callback);
  lastKnown.set(agentId, "unknown");
}

/**
 * Unregister an agent's watcher.
 */
export function unwatchAgent(agentId: string): void {
  watchers.delete(agentId);
  lastKnown.delete(agentId);
}

/**
 * Clear an agent's hook state (reset to "unknown").
 * Called when the user focuses/views an agent to acknowledge its status.
 */
export function viewAgent(agentId: string): void {
  const prev = lastKnown.get(agentId);
  // Only clear "waiting" and "done" — "thinking" should persist since the agent is still working
  if (prev === "waiting" || prev === "done") {
    lastKnown.set(agentId, "unknown");
    watchers.get(agentId)?.("unknown");
  }
}
