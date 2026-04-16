import { For, Show, createSignal, createEffect, on } from "solid-js";
import { useSession } from "../contexts/SessionContext";
import { useTerminal } from "../contexts/TerminalContext";
import {
  getAgentActivityState,
  getActivityDisplay,
} from "../lib/activity";

export function TabBar() {
  const session = useSession();
  const terminal = useTerminal();

  // Track the "last seen version" for each agent to detect unread output
  const [lastSeenVersions, setLastSeenVersions] = createSignal<
    Record<string, number>
  >({});

  const agents = () => session.activeSession?.agents ?? [];
  const activeAgentId = () => session.activeSession?.activeAgentId ?? null;

  // When the active agent changes, mark its current version as "seen" (ACTV-02: clear on focus)
  createEffect(
    on(
      () => activeAgentId(),
      (agentId) => {
        if (!agentId) return;
        const currentVersion = terminal.getAgentVersion(agentId);
        setLastSeenVersions((prev) => ({ ...prev, [agentId]: currentVersion }));
      },
    ),
  );

  // Also update last-seen when the active agent's version changes (while focused)
  createEffect(
    on(
      () => {
        const id = activeAgentId();
        return id ? terminal.getAgentVersion(id) : -1;
      },
      (version) => {
        const id = activeAgentId();
        if (!id || version < 0) return;
        setLastSeenVersions((prev) => ({ ...prev, [id]: version }));
      },
    ),
  );

  return (
    <box height={1} flexDirection="row" width="100%">
      <Show
        when={agents().length > 0}
        fallback={
          <text fg="gray">{" No agents - press Ctrl+N to add one"}</text>
        }
      >
        <For each={agents()}>
          {(agent, idx) => {
            const isActive = () => activeAgentId() === agent.id;

            const activityState = () => {
              const currentVersion = terminal.getAgentVersion(agent.id);
              const lastSeen =
                (lastSeenVersions()[agent.id] as number | undefined) ?? 0;
              const hasUnread = currentVersion > lastSeen;
              return getAgentActivityState(
                agent.status,
                isActive(),
                hasUnread,
              );
            };

            const activityDisplay = () => getActivityDisplay(activityState());

            const dotPrefix = () => {
              const display = activityDisplay();
              return display.dot ? display.dot + " " : "";
            };

            return (
              <box height={1} flexDirection="row">
                <Show when={activityDisplay().dot}>
                  <text fg={activityDisplay().color}>
                    {" " + activityDisplay().dot}
                  </text>
                </Show>
                <text
                  fg={isActive() ? "white" : "gray"}
                  bg={isActive() ? "#444444" : undefined}
                  bold={isActive()}
                  onMouseDown={(e: { preventDefault: () => void }) => {
                    e.preventDefault();
                    session.setActiveAgent(agent.id);
                  }}
                >
                  {isActive()
                    ? ` ${idx() + 1}:${agent.name} `
                    : ` ${idx() + 1}:${agent.name} \u2502`}
                </text>
              </box>
            );
          }}
        </For>
        <text fg="gray" flexGrow={1}>
          {" "}
        </text>
      </Show>
    </box>
  );
}
