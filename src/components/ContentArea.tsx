import { createSignal, Show } from "solid-js";
import { useSession } from "../contexts/SessionContext";
import { TabBar } from "./TabBar";
import { TerminalView } from "./TerminalView";
import { GitPanel } from "./GitPanel";
import type { BoxRenderable } from "@opentui/core";

const GIT_PANEL_WIDTH = 30;

export function ContentArea() {
  const session = useSession();
  const [contentWidth, setContentWidth] = createSignal(0);
  const [contentHeight, setContentHeight] = createSignal(0);

  function handleSizeChange(this: BoxRenderable) {
    setContentWidth(this.width);
    setContentHeight(this.height);
  }

  // Terminal view width: subtract git panel width when visible
  const terminalWidth = () => {
    const total = contentWidth();
    if (session.state.gitPanelVisible) {
      // Panel width + its border takes GIT_PANEL_WIDTH columns
      return Math.max(1, total - GIT_PANEL_WIDTH);
    }
    return total;
  };

  return (
    <box
      flexDirection="column"
      flexGrow={1}
      border={true}
      borderColor="gray"
      title=" AGENTS "
      titleAlignment="left"
    >
      {/* Tab bar */}
      <TabBar />

      {/* Content */}
      <Show
        when={session.activeAgent}
        fallback={
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <box flexDirection="column" alignItems="center" gap={1}>
              <text fg="gray">{"No agents in this session"}</text>
              <box flexDirection="row">
                <text fg="gray">{"Press "}</text>
                <text fg="cyan" bold>{"Ctrl+N"}</text>
                <text fg="gray">{" to add an agent"}</text>
              </box>
            </box>
          </box>
        }
      >
        {(agent) => (
          <box flexDirection="row" flexGrow={1} onSizeChange={handleSizeChange}>
            {/* Terminal view (fills available space) */}
            <Show when={contentWidth() > 0 && contentHeight() > 0}>
              <TerminalView
                agentId={agent().id}
                width={terminalWidth()}
                height={contentHeight()}
              />
            </Show>

            {/* Git panel (right side, conditionally shown) */}
            <Show when={session.state.gitPanelVisible && session.activeSession}>
              <GitPanel sessionPath={session.activeSession!.path} />
            </Show>
          </box>
        )}
      </Show>
    </box>
  );
}
