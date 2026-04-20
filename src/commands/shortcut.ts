import type { Shortcut } from "./types";

/** Parse a shortcut string like "Ctrl+S" or "Ctrl+Shift+W" into a Shortcut */
export function parseShortcut(str: string): Shortcut {
  const parts = str.split("+").map((p) => p.trim());
  const key = parts.pop()!.toLowerCase();
  const ctrl = parts.some((p) => p.toLowerCase() === "ctrl");
  const shift = parts.some((p) => p.toLowerCase() === "shift");
  return { ctrl: ctrl || undefined, shift: shift || undefined, key };
}

/** Check if a keyboard event matches a shortcut */
export function matchesShortcut(
  event: { ctrl?: boolean; shift?: boolean; name: string },
  shortcut: Shortcut
): boolean {
  if (shortcut.ctrl && !event.ctrl) return false;
  if (!shortcut.ctrl && event.ctrl) return false;
  if (shortcut.shift && !event.shift) return false;
  if (!shortcut.shift && event.shift) return false;
  return event.name === shortcut.key;
}
