import type { Accessor } from "solid-js";

export type CommandId =
  | "add-repository"
  | "remove-repository"
  | "new-session"
  | "new-agent"
  | "new-agent-claude"
  | "new-agent-codex"
  | "close-agent"
  | "close-session"
  | "open-in"
  | "open-in-finder"
  | "open-in-cursor"
  | "open-in-vscode"
  | "open-repo-root"
  | "open-repo-finder"
  | "open-repo-cursor"
  | "open-repo-vscode"
  | "toggle-sidebar"
  | "go-home";

export interface Shortcut {
  ctrl?: boolean;
  shift?: boolean;
  key: string;
}

export interface PaletteCommand {
  id: string;
  title: string;
  description?: string;
  shortcut?: string;
  keywords?: string[];
  children?: PaletteCommand[];
}

export type CommandEffect =
  | { type: "submenu"; title: string; commands: PaletteCommand[] }
  | { type: "input"; placeholder: string; onSubmit: (value: string) => void }
  | { type: "confirm"; title: string; message: string; onConfirm: () => void }
  | void;

export interface CommandDefinition {
  id: CommandId;
  title: string;
  keywords?: string[];
  shortcut?: Shortcut;
  /** Single-key shortcut shown in submenu palette */
  paletteKey?: string;
  /** Reactive accessor - when false, command is hidden from palette */
  enabled?: Accessor<boolean>;
  /** Static child command IDs for submenus */
  children?: CommandId[];
  /** What happens when the command is executed */
  execute?: () => CommandEffect;
}
