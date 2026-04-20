import { Show } from "solid-js";
import { useSession } from "../contexts/SessionContext";

export function StatusBar() {
  const session = useSession();

  const repoCount = () => session.state.repositories.length;
  const sessionCount = () => session.state.sessions.length;
  const agentCount = () => session.activeSession?.agents.length ?? 0;

  return (
    <box height={1} flexDirection="row" width="100%">
      <text fg="black" bg="#888888" bold>
        {" chofer "}
      </text>
      <text fg="gray" bg="#333333">
        {` ${repoCount()} repo${repoCount() !== 1 ? "s" : ""} \u2502 ${sessionCount()} session${sessionCount() !== 1 ? "s" : ""} \u2502 ${agentCount()} agent${agentCount() !== 1 ? "s" : ""} `}
      </text>
      <text fg="gray" bg="#222222" flexGrow={1}>
        {" "}
      </text>
      <Show when={session.state.gitPanelVisible}>
        <text fg="cyan" bg="#222222">
          {"GIT "}
        </text>
      </Show>
      <Show
        when={session.focusMode}
        fallback={
          <text fg="gray" bg="#222222">
            {"C-K cmds  C-I focus  C-G git  A-\u2191\u2193 sessions  A-\u2190\u2192 agents "}
          </text>
        }
      >
        <text fg="cyan" bg="#222222" bold>
          {" FOCUSED "}
        </text>
        <text fg="gray" bg="#222222">
          {"\u2502 Alt+Esc to exit "}
        </text>
      </Show>
    </box>
  );
}
