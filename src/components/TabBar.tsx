import { For, Show, createSignal, createEffect, on, onCleanup } from "solid-js";
import { useSession } from "../contexts/SessionContext";
import { useTerminal } from "../contexts/TerminalContext";
import {
  getAgentActivityState,
  getActivityDisplay,
} from "../lib/activity";

const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

export function TabBar() {
  const session = useSession();
  const terminal = useTerminal();

  const agents = () => session.activeSession?.agents ?? [];
  const activeAgentId = () => session.activeSession?.activeAgentId ?? null;

  // Spinner animation: only runs when at least one agent is "thinking"
  const [spinnerIdx, setSpinnerIdx] = createSignal(0);
  let spinnerTimer: ReturnType<typeof setInterval> | null = null;

  const hasThinkingAgent = () =>
    agents().some((agent) => {
      const hookState = terminal.getHookState(agent.id);
      const state = getAgentActivityState(agent.status, activeAgentId() === agent.id, hookState);
      return state === "thinking";
    });

  createEffect(
    on(hasThinkingAgent, (thinking) => {
      if (thinking && !spinnerTimer) {
        spinnerTimer = setInterval(() => {
          setSpinnerIdx((i) => (i + 1) % SPINNER_FRAMES.length);
        }, 80);
      } else if (!thinking && spinnerTimer) {
        clearInterval(spinnerTimer);
        spinnerTimer = null;
        setSpinnerIdx(0);
      }
    }),
  );

  onCleanup(() => {
    if (spinnerTimer) clearInterval(spinnerTimer);
  });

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
              const hookState = terminal.getHookState(agent.id);
              return getAgentActivityState(agent.status, isActive(), hookState);
            };

            const activityDisplay = () => getActivityDisplay(activityState());

            const indicator = () => {
              const display = activityDisplay();
              if (display.animated) {
                return SPINNER_FRAMES[spinnerIdx()] ?? SPINNER_FRAMES[0]!;
              }
              return display.dot;
            };

            return (
              <box height={1} flexDirection="row">
                <Show when={indicator()}>
                  <text fg={activityDisplay().color}>
                    {" " + indicator()}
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
