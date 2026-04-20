import { For, Show } from "solid-js";
import { useSession } from "../contexts/SessionContext";
import { useTerminal } from "../contexts/TerminalContext";
import {
  getAgentActivityState,
  getActivityDisplay,
  aggregateActivityStates,
  type ActivityState,
} from "../lib/activity";

const SIDEBAR_WIDTH = 28;

export function Sidebar() {
  const session = useSession();
  const terminal = useTerminal();

  const activeAgentId = () => session.activeSession?.activeAgentId ?? null;

  /** Get the aggregated activity state for all agents in a session */
  function sessionActivityState(
    sessionAgents: Array<{ id: string; status: string }>,
    activeSessionAgentId: string | null,
  ): ActivityState {
    const states = sessionAgents.map((agent) => {
      const hookState = terminal.getHookState(agent.id);
      const isFocused =
        agent.id === activeAgentId() &&
        agent.id === activeSessionAgentId;
      return getAgentActivityState(
        agent.status as "idle" | "running" | "stopped" | "error",
        isFocused,
        hookState,
      );
    });
    return aggregateActivityStates(states);
  }

  return (
    <Show when={session.state.sidebarVisible}>
      <box
        flexDirection="column"
        width={SIDEBAR_WIDTH}
        border={true}
        borderColor="gray"
        title=" SESSIONS "
        titleAlignment="left"
      >
        {/* Home row */}
        <box
          height={1}
          paddingLeft={1}
          paddingRight={1}
          onMouseDown={(e: { preventDefault: () => void }) => {
            e.preventDefault();
            session.deselect();
          }}
        >
          <text
            fg={session.state.activeSessionId === null ? "cyan" : "gray"}
            bold={session.state.activeSessionId === null}
          >
            {session.state.activeSessionId === null ? "\u25B8 Home" : "  Home"}
          </text>
        </box>

        {/* Repository groups */}
        <box flexDirection="column" flexGrow={1} paddingLeft={1} paddingRight={1}>
          <Show
            when={session.state.repositories.length > 0}
            fallback={<text fg="gray">{"No repositories yet"}</text>}
          >
            <For each={session.state.repositories}>
              {(repo) => {
                const repoSessions = () => session.sessionsForRepo(repo.id);
                return (
                  <box flexDirection="column">
                    {/* Repo header */}
                    <box height={1}>
                      <text fg="cyan" bold>
                        {`\u25BE ${repo.name}`}
                      </text>
                    </box>
                    {/* Sessions in this repo */}
                    <Show
                      when={repoSessions().length > 0}
                      fallback={
                        <box height={1}>
                          <text fg="#555555">{"  No sessions"}</text>
                        </box>
                      }
                    >
                      <For each={repoSessions()}>
                        {(ses) => {
                          const isActive = () =>
                            session.state.activeSessionId === ses.id;
                          const agentCount = () => ses.agents.length;

                          const activityState = () =>
                            sessionActivityState(
                              ses.agents,
                              ses.activeAgentId,
                            );
                          const activityDisplay = () =>
                            getActivityDisplay(activityState());

                          return (
                            <box
                              height={1}
                              width="100%"
                              flexDirection="row"
                              onMouseDown={(e: {
                                preventDefault: () => void;
                              }) => {
                                e.preventDefault();
                                session.setActiveSession(ses.id);
                              }}
                            >
                              <text
                                fg={isActive() ? "white" : "gray"}
                                bg={isActive() ? "#333333" : undefined}
                                bold={isActive()}
                              >
                                {`  ${isActive() ? "\u25B8" : " "} ${ses.name} (${agentCount()})`}
                              </text>
                              <Show when={activityDisplay().dot}>
                                <text fg={activityDisplay().color}>
                                  {" " + activityDisplay().dot}
                                </text>
                              </Show>
                            </box>
                          );
                        }}
                      </For>
                    </Show>
                  </box>
                );
              }}
            </For>
          </Show>
        </box>

        {/* Footer hint */}
        <box height={1} paddingLeft={1} flexDirection="row">
          <Show
            when={session.state.repositories.length > 0}
            fallback={
              <text fg="gray">{"Ctrl+K add repo"}</text>
            }
          >
            <text fg="cyan">{"Ctrl+S"}</text>
            <text fg="gray">{" new session"}</text>
          </Show>
        </box>
      </box>
    </Show>
  );
}
