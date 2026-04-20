import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { useSession } from "../contexts/SessionContext";
import { setContentDimensions, useTerminal } from "../contexts/TerminalContext";
import { TabBar } from "./TabBar";
import { TerminalView } from "./TerminalView";
import type { BoxRenderable } from "@opentui/core";

const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

export function ContentArea() {
  const session = useSession();
  const terminal = useTerminal();
  const [contentWidth, setContentWidth] = createSignal(0);
  const [contentHeight, setContentHeight] = createSignal(0);
  const [spinnerIdx, setSpinnerIdx] = createSignal(0);

  const isLoading = () => {
    const agent = session.activeAgent;
    if (!agent || agent.status !== "running") return false;
    return terminal.getAgentVersion(agent.id) === 0;
  };

  createEffect(() => {
    if (isLoading()) {
      const id = setInterval(() => setSpinnerIdx((i) => (i + 1) % SPINNER.length), 80);
      onCleanup(() => clearInterval(id));
    }
  });

  function handleSizeChange(this: BoxRenderable) {
    setContentWidth(this.width);
    setContentHeight(this.height);
    // Cache for PTY spawns so new agents start at the correct size
    setContentDimensions(this.width, this.height);
  }

  return (
    <box
      flexDirection="column"
      flexGrow={1}
      border={true}
      borderColor={session.focusMode ? "cyan" : "gray"}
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
          <box flexGrow={1} onSizeChange={handleSizeChange}>
            <Show
              when={!isLoading()}
              fallback={
                <box flexGrow={1} alignItems="center" justifyContent="center">
                  <text fg="cyan">{SPINNER[spinnerIdx()]}</text>
                  <text fg="gray">{" Starting agent..."}</text>
                </box>
              }
            >
              <Show when={contentWidth() > 0 && contentHeight() > 0}>
                <TerminalView
                  agentId={agent().id}
                  width={contentWidth()}
                  height={contentHeight()}
                />
              </Show>
            </Show>
          </box>
        )}
      </Show>
    </box>
  );
}
