/**
 * Hook-driven activity state logic for TabBar and Sidebar.
 *
 * Activity states:
 * - "thinking" : agent is processing / running tools (animated spinner, cyan)
 * - "waiting"  : agent needs user input (yellow filled circle)
 * - "done"     : agent finished a response (green check mark)
 * - "idle"     : nothing happening — stopped PTY, viewed/acknowledged, or no events yet (gray hollow circle)
 * - "none"     : focused agent tab (hidden, no indicator)
 *
 * Transitions are driven by OSC 777 events parsed from PTY output
 * by status-watcher, and by the "view" action when focusing an agent.
 */

import type { AgentStatus } from "../services/types";
import type { HookAgentState } from "../services/status-watcher";

export type ActivityState = "thinking" | "waiting" | "done" | "idle" | "none";

export type { HookAgentState };

export interface ActivityDisplay {
  dot: string;
  color: string;
  animated: boolean;
}

/**
 * Determine the activity state for a single agent.
 *
 * @param agentStatus - The agent's process status (running, stopped, etc.)
 * @param isFocused   - Whether this agent's tab is currently focused
 * @param hookState   - Hook-driven state from status-watcher
 */
export function getAgentActivityState(
  agentStatus: AgentStatus,
  isFocused: boolean,
  hookState: HookAgentState,
): ActivityState {
  // Stopped or error agents → idle (gray circle)
  if (agentStatus === "stopped" || agentStatus === "error") return "idle";

  // Currently focused → no indicator
  if (isFocused) return "none";

  // Running agent: use hook state to determine activity
  if (agentStatus === "running") {
    if (hookState === "thinking") return "thinking";
    if (hookState === "waiting") return "waiting";
    if (hookState === "done") return "done";
    // "unknown" → idle (nothing happening yet or state was cleared by viewing)
    return "idle";
  }

  return "none";
}

/**
 * Get the display representation for an activity state.
 */
export function getActivityDisplay(state: ActivityState): ActivityDisplay {
  switch (state) {
    case "thinking":
      return { dot: "\u25CF", color: "cyan", animated: true }; // filled circle cyan; TabBar overrides with spinner
    case "waiting":
      return { dot: "\u25CF", color: "yellow", animated: false }; // filled circle, yellow
    case "done":
      return { dot: "\u2714", color: "green", animated: false }; // heavy check mark, green
    case "idle":
      return { dot: "\u25CB", color: "gray", animated: false }; // hollow circle, gray
    case "none":
      return { dot: "", color: "", animated: false };
  }
}

/**
 * Aggregate activity states for a session (highest priority wins).
 * Priority: thinking > waiting > done > idle > none
 */
export function aggregateActivityStates(states: ActivityState[]): ActivityState {
  const priority: Record<ActivityState, number> = {
    thinking: 4,
    waiting: 3,
    done: 2,
    idle: 1,
    none: 0,
  };

  let highest: ActivityState = "none";
  let highestPriority = 0;

  for (const state of states) {
    const p = priority[state];
    if (p > highestPriority) {
      highestPriority = p;
      highest = state;
    }
  }

  return highest;
}
