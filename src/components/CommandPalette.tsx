import { createSignal, createMemo, createEffect, For, Show } from "solid-js";
import { useKeyboard as useOpenTUIKeyboard, usePaste, useTerminalDimensions } from "@opentui/solid";
import type { KeyEvent, PasteEvent } from "@opentui/core";
import type { PaletteCommand } from "../commands";

interface CommandPaletteProps {
  commands: PaletteCommand[];
  onSelect: (command: PaletteCommand) => void;
  onClose: () => void;
  show: boolean;
  initialBreadcrumb?: { title: string; commands: PaletteCommand[] }[];
  /** When set, palette acts as a text input. Enter submits the query text. */
  inputMode?: { placeholder: string; onSubmit: (value: string) => void };
}

function filterCommands(commands: PaletteCommand[], query: string): PaletteCommand[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return commands;

  const terms = trimmed.split(/\s+/).filter(Boolean);
  return commands.filter((cmd) => {
    const haystack = [
      cmd.title,
      cmd.description ?? "",
      ...(cmd.keywords ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function CommandPalette(props: CommandPaletteProps) {
  const dimensions = useTerminalDimensions();
  const [query, setQuery] = createSignal("");
  const [selectedIndex, setSelectedIndex] = createSignal(0);
  const [breadcrumb, setBreadcrumb] = createSignal<{ title: string; commands: PaletteCommand[] }[]>(
    props.initialBreadcrumb ?? []
  );

  // Reset breadcrumb when initialBreadcrumb changes (e.g. opening with submenu)
  createEffect(() => {
    if (props.show) {
      setBreadcrumb(props.initialBreadcrumb ?? []);
      setQuery("");
      setSelectedIndex(0);
    }
  });

  const currentCommands = () => {
    const crumbs = breadcrumb();
    return crumbs.length > 0 ? crumbs[crumbs.length - 1].commands : props.commands;
  };

  const breadcrumbLabel = () => {
    const crumbs = breadcrumb();
    return crumbs.map((c) => c.title).join(" > ");
  };

  const filtered = createMemo(() => filterCommands(currentCommands(), query()));

  const isInputMode = () => !!props.inputMode;
  const overlayWidth = () => Math.min(60, dimensions().width - 6);
  const maxVisibleItems = () => isInputMode() ? 0 : Math.min(filtered().length, Math.max(1, dimensions().height - 10));
  const overlayHeight = () => isInputMode() ? 3 : maxVisibleItems() + 3;
  const overlayX = () => Math.floor((dimensions().width - overlayWidth()) / 2);
  const overlayY = () => Math.max(1, Math.floor(dimensions().height * 0.15));

  const visibleStart = createMemo(() => {
    const count = filtered().length;
    const visible = maxVisibleItems();
    if (count <= visible) return 0;
    const half = Math.floor(visible / 2);
    return Math.min(
      Math.max(0, selectedIndex() - half),
      Math.max(0, count - visible)
    );
  });

  const visibleCommands = createMemo(() =>
    filtered().slice(visibleStart(), visibleStart() + maxVisibleItems())
  );

  const reset = () => {
    setQuery("");
    setSelectedIndex(0);
    setBreadcrumb([]);
  };

  const selectCommand = (cmd: PaletteCommand) => {
    if (cmd.children && cmd.children.length > 0) {
      setBreadcrumb((b) => [...b, { title: cmd.title, commands: cmd.children! }]);
      setQuery("");
      setSelectedIndex(0);
    } else {
      reset();
      props.onSelect(cmd);
    }
  };

  const goBack = () => {
    setBreadcrumb((b) => b.slice(0, -1));
    setQuery("");
    setSelectedIndex(0);
  };

  // Bracketed paste (Cmd+V in most terminals)
  usePaste((e: PasteEvent) => {
    if (!props.show) return;
    e.preventDefault();
    const text = new TextDecoder().decode(e.bytes).trim();
    if (text) {
      setQuery((q) => q + text);
      setSelectedIndex(0);
    }
  });

  useOpenTUIKeyboard((e: KeyEvent) => {
    if (!props.show) return;
    e.preventDefault();

    // Paste: Ctrl+V (fallback, reads clipboard via pbpaste)
    if (e.ctrl && e.name === "v") {
      const proc = Bun.spawnSync(["pbpaste"]);
      const text = new TextDecoder().decode(proc.stdout).trim();
      if (text) {
        setQuery((q) => q + text);
        setSelectedIndex(0);
      }
      return;
    }

    if (e.name === "escape") {
      if (breadcrumb().length > 0) {
        goBack();
      } else {
        reset();
        props.onClose();
      }
      return;
    }

    if (e.name === "up" || (e.ctrl && e.name === "p")) {
      setSelectedIndex((i) => Math.max(0, i - 1));
      return;
    }
    if (e.name === "down" || (e.ctrl && e.name === "n")) {
      setSelectedIndex((i) => Math.min(filtered().length - 1, i + 1));
      return;
    }

    if (e.name === "return") {
      if (props.inputMode) {
        const val = query().trim();
        if (val) {
          reset();
          props.inputMode.onSubmit(val);
        }
        return;
      }
      const cmd = filtered()[selectedIndex()];
      if (cmd) selectCommand(cmd);
      return;
    }

    if (e.name === "backspace") {
      if (query() === "" && breadcrumb().length > 0) {
        goBack();
      } else {
        setQuery((q) => q.slice(0, -1));
        setSelectedIndex(0);
      }
      return;
    }


    if (e.sequence && e.sequence.length === 1 && !e.ctrl && !e.meta) {
      // If query is empty and not in input mode, check for single-key shortcut match
      if (query() === "" && !isInputMode()) {
        const key = e.sequence.toUpperCase();
        const match = filtered().find((cmd) => cmd.shortcut?.toUpperCase() === key);
        if (match) {
          selectCommand(match);
          return;
        }
      }
      setQuery((q) => q + e.sequence);
      setSelectedIndex(0);
      return;
    }
  });

  return (
    <Show when={props.show}>
      <box
        position="absolute"
        left={overlayX()}
        top={overlayY()}
        width={overlayWidth()}
        height={overlayHeight()}
        border={true}
        borderStyle="round"
        borderColor="cyan"
        backgroundColor="#1a1a1a"
        zIndex={200}
        title=" Command Palette "
        titleAlignment="left"
      >
        {/* Breadcrumb + search input */}
        <box height={1} paddingLeft={1} paddingRight={1} flexDirection="row">
          <Show when={breadcrumb().length > 0}>
            <text fg="#555555">{`${breadcrumbLabel()} > `}</text>
          </Show>
          <text fg="cyan">{"\u276F "}</text>
          <text fg={query() ? "white" : "#555555"}>
            {query() || (isInputMode() ? props.inputMode!.placeholder : " ")}
          </text>
        </box>

        {/* Results */}
        <For each={visibleCommands()}>
          {(cmd, idx) => {
            const globalIdx = () => visibleStart() + idx();
            const isSelected = () => globalIdx() === selectedIndex();
            const hasChildren = () => !!(cmd.children && cmd.children.length > 0);
            return (
              <box
                height={1}
                paddingLeft={1}
                paddingRight={1}
                flexDirection="row"
                onMouseDown={(e: { preventDefault: () => void }) => {
                  e.preventDefault();
                  setSelectedIndex(globalIdx());
                  selectCommand(cmd);
                }}
              >
                <text
                  fg={isSelected() ? "white" : "gray"}
                  bg={isSelected() ? "#333333" : undefined}
                  bold={isSelected()}
                  flexGrow={1}
                >
                  {isSelected() ? `\u25B8 ${cmd.title}` : `  ${cmd.title}`}
                </text>
                <Show when={cmd.shortcut}>
                  <text fg="#555555">{` ${cmd.shortcut}`}</text>
                </Show>
                <Show when={hasChildren()}>
                  <text fg="#555555">{" \u203A"}</text>
                </Show>
              </box>
            );
          }}
        </For>
      </box>
    </Show>
  );
}
