/**
 * Shared activity state logic for TabBar and Sidebar.
 *
 * Activity states:
 * - "active"     : agent has unread output (green/cyan dot)
 * - "idle"       : agent running but no unread output (gray dot)
 * - "needs-input": agent is waiting for user input (yellow dot)
 * - "none"       : agent stopped/error or is currently focused (no dot)
 *
 * v1 heuristic for "needs-input": not currently detected.
 * Future versions could check for prompt patterns in terminal output.
 * For now, "needs-input" is never returned -- agents are either active, idle, or none.
 */

import type { AgentStatus } from "../services/types";

export type ActivityState = "active" | "idle" | "needs-input" | "none";

export interface ActivityDisplay {
  dot: string;
  color: string;
}

/**
 * Determine the activity state for a single agent.
 *
 * @param agentStatus - The agent's process status (running, stopped, etc.)
 * @param isFocused   - Whether this agent's tab is currently focused
 * @param hasUnread   - Whether the agent has new unread output since last viewed
 */
export function getAgentActivityState(
  agentStatus: AgentStatus,
  isFocused: boolean,
  hasUnread: boolean,
): ActivityState {
  // Stopped or error agents: no activity
  if (agentStatus === "stopped" || agentStatus === "error") return "none";

  // Currently focused: no dot (user is viewing it)
  if (isFocused) return "none";

  // Has unread output: active
  if (hasUnread) return "active";

  // Running but no unread: idle
  if (agentStatus === "running") return "idle";

  return "none";
}

/**
 * Get the display representation for an activity state.
 */
export function getActivityDisplay(state: ActivityState): ActivityDisplay {
  switch (state) {
    case "active":
      return { dot: "\u25CF", color: "cyan" }; // filled circle, cyan
    case "idle":
      return { dot: "\u25CB", color: "gray" }; // hollow circle, gray
    case "needs-input":
      return { dot: "\u25CF", color: "yellow" }; // filled circle, yellow
    case "none":
      return { dot: "", color: "" };
  }
}

/**
 * Aggregate activity states for a session (highest priority wins).
 * Priority: needs-input (yellow) > active (cyan) > idle (gray) > none
 */
export function aggregateActivityStates(states: ActivityState[]): ActivityState {
  const priority: Record<ActivityState, number> = {
    "needs-input": 3,
    active: 2,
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
