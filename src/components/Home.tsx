import { createSignal, createMemo, For, Show } from "solid-js";
import { useKeyboard as useOpenTUIKeyboard, usePaste } from "@opentui/solid";
import type { KeyEvent, PasteEvent } from "@opentui/core";
import { useSession } from "../contexts/SessionContext";
import { useCommands } from "../commands";

export function Home() {
  const session = useSession();
  const commands = useCommands();

  const [query, setQuery] = createSignal("");
  const [selectedIndex, setSelectedIndex] = createSignal(0);

  const filtered = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (!q) return session.state.repositories;
    return session.state.repositories.filter((r) =>
      r.name.toLowerCase().includes(q),
    );
  });

  const isOverlayOpen = () => commands.paletteOpen() || commands.confirm().show;

  const selectRepo = (repoId: string) => {
    // Navigate to the most recent session for this repo, or create one
    const repoSessions = session.sessionsForRepo(repoId);
    if (repoSessions.length > 0) {
      // Pick the most recently created session
      const latest = repoSessions.reduce((a, b) =>
        a.createdAt > b.createdAt ? a : b,
      );
      session.setActiveSession(latest.id);
    } else {
      session.addSession(repoId);
    }
  };

  usePaste((e: PasteEvent) => {
    if (isOverlayOpen()) return;
    e.preventDefault();
    const text = new TextDecoder().decode(e.bytes).trim();
    if (text) {
      setQuery((q) => q + text);
      setSelectedIndex(0);
    }
  });

  useOpenTUIKeyboard((e: KeyEvent) => {
    if (isOverlayOpen()) return;
    // Skip events already handled by CommandContext (e.g. Ctrl+K, Ctrl+S)
    if (e.defaultPrevented) return;

    if (e.name === "up" || (e.ctrl && e.name === "p")) {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(0, i - 1));
      return;
    }
    if (e.name === "down" || (e.ctrl && e.name === "n")) {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(filtered().length - 1, i + 1));
      return;
    }

    if (e.name === "return") {
      e.preventDefault();
      const repo = filtered()[selectedIndex()];
      if (repo) selectRepo(repo.id);
      return;
    }

    if (e.name === "escape") {
      e.preventDefault();
      setQuery("");
      setSelectedIndex(0);
      return;
    }

    if (e.name === "backspace") {
      e.preventDefault();
      setQuery((q) => q.slice(0, -1));
      setSelectedIndex(0);
      return;
    }

    // Character input (same guard as CommandPalette)
    if (e.sequence && e.sequence.length === 1 && !e.ctrl && !e.meta) {
      e.preventDefault();
      setQuery((q) => q + e.sequence);
      setSelectedIndex(0);
      return;
    }
  });

  return (
    <box
      flexDirection="column"
      flexGrow={1}
      alignItems="center"
      justifyContent="center"
    >
      <ascii_font text="chofer" font="block" color="cyan" marginBottom={2} />

      <text fg="#555555">{"AI coding agent manager"}</text>

      <box height={2} />

      {/* Search widget */}
      <box flexDirection="column" width={50}>
        {/* Search input */}
        <box height={1} flexDirection="row" paddingLeft={1} paddingRight={1}>
          <text fg="cyan">{"\u276F "}</text>
          <text fg={query() ? "white" : "#555555"}>
            {query() || "Search repositories..."}
          </text>
        </box>

        {/* Results */}
        <Show
          when={session.state.repositories.length > 0}
          fallback={
            <box flexDirection="column" alignItems="center" paddingTop={1}>
              <text fg="#555555">{"No repositories yet"}</text>
              <box flexDirection="row">
                <text fg="#555555">{"Press "}</text>
                <text fg="cyan">{"Ctrl+K"}</text>
                <text fg="#555555">{' → "Add Repository"'}</text>
              </box>
            </box>
          }
        >
          <For each={filtered()}>
            {(repo, idx) => {
              const isSelected = () => idx() === selectedIndex();
              return (
                <box
                  height={1}
                  paddingLeft={1}
                  paddingRight={1}
                  flexDirection="row"
                  onMouseDown={(e: { preventDefault: () => void }) => {
                    e.preventDefault();
                    selectRepo(repo.id);
                  }}
                >
                  <text
                    fg={isSelected() ? "white" : "gray"}
                    bg={isSelected() ? "#333333" : undefined}
                    flexGrow={1}
                  >
                    {isSelected() ? `\u25B8 ${repo.name}` : `  ${repo.name}`}
                  </text>
                </box>
              );
            }}
          </For>
          <Show when={query() && filtered().length === 0}>
            <box paddingLeft={1} height={1}>
              <text fg="#555555">{"  No matches"}</text>
            </box>
          </Show>
        </Show>
      </box>

      <box height={2} />

      {/* Quick actions */}
      <box flexDirection="row" gap={3}>
        <box flexDirection="row">
          <text fg="cyan">{"Enter "}</text>
          <text fg="#555555">{"select"}</text>
        </box>
        <box flexDirection="row">
          <text fg="cyan">{"Ctrl+K "}</text>
          <text fg="#555555">{"commands"}</text>
        </box>
      </box>
    </box>
  );
}
