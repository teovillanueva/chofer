import type { CommandDefinition, CommandId, PaletteCommand } from "./types";

const registry = new Map<CommandId, CommandDefinition>();

export function defineCommand(def: CommandDefinition): void {
  registry.set(def.id, def);
}

export function getCommand(id: CommandId): CommandDefinition | undefined {
  return registry.get(id);
}

export function getAllCommands(): CommandDefinition[] {
  return Array.from(registry.values());
}

/** Build the palette-visible command list, respecting `enabled` and resolving children */
export function getAvailableCommands(): PaletteCommand[] {
  return getAllCommands()
    .filter((def) => {
      // Only show top-level commands (not children referenced by parents)
      const isChild = getAllCommands().some(
        (parent) => parent.children?.includes(def.id)
      );
      if (isChild) return false;
      if (def.enabled && !def.enabled()) return false;
      return true;
    })
    .map(defToPaletteCommand);
}

function defToPaletteCommand(def: CommandDefinition): PaletteCommand {
  const cmd: PaletteCommand = {
    id: def.id,
    title: def.title,
    keywords: def.keywords,
    shortcut: def.shortcut ? formatShortcut(def.shortcut) : def.paletteKey,
  };
  if (def.children) {
    cmd.children = def.children
      .map((childId) => registry.get(childId))
      .filter((c): c is CommandDefinition => !!c)
      .map(defToPaletteCommand);
  }
  return cmd;
}

function formatShortcut(s: { ctrl?: boolean; shift?: boolean; key: string }): string {
  const parts: string[] = [];
  if (s.ctrl) parts.push("Ctrl");
  if (s.shift) parts.push("Shift");
  parts.push(s.key.toUpperCase());
  return parts.join("+");
}

export function clearRegistry(): void {
  registry.clear();
}
