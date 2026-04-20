import { createContext, createSignal, onCleanup, useContext, type ParentProps } from "solid-js";
import { useKeyboard as useOpenTUIKeyboard, usePaste } from "@opentui/solid";
import type { KeyEvent, PasteEvent } from "@opentui/core";
import { useSession } from "../contexts/SessionContext";
import { useTerminal } from "../contexts/TerminalContext";
import type { CommandEffect, PaletteCommand } from "./types";
import { getAvailableCommands, getCommand, getAllCommands } from "./registry";
import { logger } from "../services/logger";
import { matchesShortcut } from "./shortcut";
import { registerAllCommands } from "./definitions";
import { encodeKeyForEmulator } from "../terminal/key-encoder";
import type { KeyboardEvent as EncoderKeyEvent } from "../terminal/key-encoder-types";
import { getAgentPty } from "../services/pty";

/**
 * Pure function classifying what action to take for a given key event,
 * based on focus mode state, key name, and active agent.
 * Exported for unit testing.
 */
export function classifyKeyAction(
  focusMode: boolean,
  keyName: string,
  ctrl: boolean,
  alt: boolean,
  activeAgent: { status: string } | undefined,
  overlayOpen: boolean,
): "exit-focus" | "enter-focus" | "forward-to-pty" | "show-toast" | "passthrough" {
  if (focusMode) {
    if (alt && keyName === "escape") return "exit-focus";
    return "forward-to-pty";
  }
  if (!overlayOpen && keyName === "i" && ctrl && activeAgent) {
    if (activeAgent.status === "running") return "enter-focus";
    if (activeAgent.status === "stopped" || activeAgent.status === "error") return "show-toast";
  }
  return "passthrough";
}

interface ConfirmState {
  show: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
}

interface CommandContextValue {
  paletteOpen: () => boolean;
  paletteBreadcrumb: () => { title: string; commands: PaletteCommand[] }[];
  paletteInputMode: () => { placeholder: string; onSubmit: (value: string) => void } | undefined;
  paletteCommands: () => PaletteCommand[];
  confirm: () => ConfirmState;
  toast: () => string | null;
  executeCommand: (cmd: PaletteCommand) => void;
  closePalette: () => void;
  closeConfirm: () => void;
  handleConfirm: () => void;
}

const CommandContext = createContext<CommandContextValue>();

function adaptKeyEvent(e: KeyEvent): EncoderKeyEvent {
  return {
    key: e.name,
    ctrl: e.ctrl,
    alt: e.option, // OpenTUI 'option' = Alt
    shift: e.shift,
    meta: e.meta,
    sequence: e.sequence,
    eventType: e.eventType as "press" | "repeat" | "release",
  };
}

export function CommandProvider(props: ParentProps) {
  const session = useSession();
  const terminal = useTerminal();

  // Register all commands (has access to session context)
  registerAllCommands();

  // DIAGNOSTIC: heartbeat to verify event loop is alive
  const heartbeatId = setInterval(() => {
    logger.debug({ tick: Date.now() }, "HEARTBEAT");
  }, 2000);
  onCleanup(() => clearInterval(heartbeatId));

  // ── Palette state ────────────────────────────────────────────────

  const [paletteOpen, setPaletteOpen] = createSignal(false);
  const [paletteBreadcrumb, setPaletteBreadcrumb] = createSignal<
    { title: string; commands: PaletteCommand[] }[]
  >([]);
  const [paletteInputMode, setPaletteInputMode] = createSignal<
    { placeholder: string; onSubmit: (value: string) => void } | undefined
  >(undefined);

  // ── Confirm state ────────────────────────────────────────────────

  const [confirm, setConfirm] = createSignal<ConfirmState>({
    show: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  // ── Toast state ──────────────────────────────────────────────────

  const [toast, setToast] = createSignal<string | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => toastTimer && clearTimeout(toastTimer));
  const showToast = (msg: string) => {
    if (toastTimer) clearTimeout(toastTimer);
    setToast(msg);
    toastTimer = setTimeout(() => setToast(null), 3000);
  };

  // ── Focus mode: key forwarding ──────────────────────────────────

  function forwardKeyToPty(e: KeyEvent): void {
    const agentId = session.activeAgent?.id;
    if (!agentId) return;

    // Snap to bottom if scrolled up
    terminal.scrollToBottom(agentId);

    const emulator = terminal.getEmulator(agentId);
    const encoded = encodeKeyForEmulator(adaptKeyEvent(e), emulator);
    if (encoded) {
      const pty = getAgentPty(agentId);
      pty?.write(encoded);
    }
  }

  // ── Actions ──────────────────────────────────────────────────────

  const closePalette = () => {
    setPaletteOpen(false);
    setPaletteBreadcrumb([]);
    setPaletteInputMode(undefined);
  };

  const closeConfirm = () => {
    setConfirm({ show: false, title: "", message: "", onConfirm: () => {} });
  };

  const handleConfirm = () => {
    confirm().onConfirm();
    closeConfirm();
  };

  const routeEffect = (effect: CommandEffect) => {
    if (!effect) return;
    switch (effect.type) {
      case "submenu":
        setPaletteInputMode(undefined);
        setPaletteBreadcrumb([{ title: effect.title, commands: effect.commands }]);
        setPaletteOpen(true);
        break;
      case "input":
        setPaletteInputMode({ placeholder: effect.placeholder, onSubmit: wrapInputSubmit(effect.onSubmit) });
        setPaletteBreadcrumb([]);
        setPaletteOpen(true);
        break;
      case "confirm":
        setConfirm({ show: true, title: effect.title, message: effect.message, onConfirm: effect.onConfirm });
        break;
    }
  };

  /** Wrap input onSubmit to close palette and handle errors */
  const wrapInputSubmit = (onSubmit: (value: string) => void) => {
    return (value: string) => {
      closePalette();
      try {
        const result: unknown = onSubmit(value);
        // If it returns a promise (like addRepository), catch errors
        if (result && typeof (result as any).catch === "function") {
          (result as any).catch((err: Error) => showToast(err.message));
        }
      } catch (err: any) {
        showToast(err.message ?? String(err));
      }
    };
  };

  const executeCommand = (cmd: PaletteCommand) => {
    // Look up in registry by CommandId
    const def = getCommand(cmd.id as any);

    if (def) {
      // "add-repository" returns an input effect — don't close palette yet
      if (def.execute) {
        const effect = def.execute();
        if (effect && (effect.type === "input")) {
          // Route effect without closing palette
          routeEffect(effect);
          return;
        }
        closePalette();
        routeEffect(effect);
        return;
      }
      // Command with children but no execute: open submenu
      if (def.children) {
        const childCommands: PaletteCommand[] = def.children
          .map((childId) => getCommand(childId))
          .filter((c): c is NonNullable<typeof c> => !!c)
          .map((c) => ({
            id: c.id,
            title: c.title,
            keywords: c.keywords,
            shortcut: c.paletteKey,
            children: undefined,
          }));
        routeEffect({ type: "submenu", title: def.title, commands: childCommands });
        return;
      }
    }

    // Dynamic commands (e.g. "new-session-in-<repoId>")
    closePalette();
    if (cmd.id.startsWith("new-session-in-")) {
      const repoId = cmd.id.replace("new-session-in-", "");
      session.addSession(repoId);
    }
  };

  const paletteCommands = () => getAvailableCommands();

  // ── Keyboard shortcuts ───────────────────────────────────────────

  const anyOverlayOpen = () => paletteOpen() || confirm().show;

  useOpenTUIKeyboard((e: KeyEvent) => {
    // -- Focus mode gate (MUST be first) --
    const action = classifyKeyAction(
      session.focusMode,
      e.name,
      e.ctrl,
      e.option,
      session.activeAgent,
      anyOverlayOpen(),
    );

    // DEBUG: log every keypress to diagnose keyboard issues
    logger.debug({
      key: e.name,
      ctrl: e.ctrl,
      alt: e.option,
      shift: e.shift,
      sequence: e.sequence,
      eventType: e.eventType,
      action,
      focusMode: session.focusMode,
      hasAgent: !!session.activeAgent,
      agentStatus: session.activeAgent?.status,
      overlayOpen: anyOverlayOpen(),
    }, "KEY_EVENT");

    if (action === "exit-focus") {
      e.preventDefault();
      session.exitFocusMode();
      return;
    }
    if (action === "forward-to-pty") {
      forwardKeyToPty(e);
      e.preventDefault();
      return;
    }
    if (action === "enter-focus") {
      e.preventDefault();
      session.enterFocusMode();
      return;
    }
    if (action === "show-toast") {
      e.preventDefault();
      showToast(`Agent is ${session.activeAgent!.status} -- restart to interact`);
      return;
    }

    // -- Normal mode (action === "passthrough") --

    // Ctrl+K: toggle palette (always available)
    if (e.ctrl && e.name === "k") {
      e.preventDefault();
      setPaletteInputMode(undefined);
      setPaletteBreadcrumb([]);
      setPaletteOpen((v) => !v);
      return;
    }

    // When overlay is open, don't process other shortcuts
    if (anyOverlayOpen()) return;

    // Check registered command shortcuts
    const allDefs = getAllCommands();
    for (const def of allDefs) {
      if (!def.shortcut) continue;
      if (matchesShortcut(e, def.shortcut)) {
        e.preventDefault();
        // Check enabled
        if (def.enabled && !def.enabled()) return;
        if (def.execute) {
          routeEffect(def.execute());
        } else if (def.children) {
          // Open submenu
          const childCommands: PaletteCommand[] = def.children
            .map((childId) => getCommand(childId))
            .filter((c): c is NonNullable<typeof c> => !!c)
            .map((c) => ({
              id: c.id,
              title: c.title,
              keywords: c.keywords,
              shortcut: c.paletteKey,
            }));
          routeEffect({ type: "submenu", title: def.title, commands: childCommands });
        }
        return;
      }
    }

    // ── Navigation shortcuts (not commands) ──────────────────────

    // Alt+1-9: switch to agent tab N
    if (e.option && e.name >= "1" && e.name <= "9") {
      e.preventDefault();
      const agents = session.activeSession?.agents;
      if (!agents) return;
      const idx = parseInt(e.name) - 1;
      const agent = agents[idx];
      if (agent) {
        session.setActiveAgent(agent.id);
      }
      return;
    }

    // Alt+Up/Down: navigate sessions
    if (e.option && (e.name === "up" || e.name === "down")) {
      e.preventDefault();
      const sessions = session.state.sessions;
      if (sessions.length === 0) return;
      const currentIdx = sessions.findIndex(
        (s) => s.id === session.state.activeSessionId
      );
      const nextIdx =
        e.name === "up"
          ? (currentIdx - 1 + sessions.length) % sessions.length
          : (currentIdx + 1) % sessions.length;
      const nextSession = sessions[nextIdx];
      if (nextSession) session.setActiveSession(nextSession.id);
      return;
    }

    // Alt+Left/Right: navigate agents
    // Standard xterm: e.option with "left"/"right"
    // macOS default: Alt+Left sends \x1bb (word back), Alt+Right sends \x1bf (word fwd)
    const isAltLeft = (e.option && e.name === "left") || e.sequence === "\x1bb";
    const isAltRight = (e.option && e.name === "right") || e.sequence === "\x1bf";
    if (isAltLeft || isAltRight) {
      e.preventDefault();
      const agents = session.activeSession?.agents;
      if (!agents || agents.length === 0) return;
      const activeId = session.activeSession?.activeAgentId;
      const currentIdx = agents.findIndex((a) => a.id === activeId);
      const nextIdx =
        isAltLeft
          ? (currentIdx - 1 + agents.length) % agents.length
          : (currentIdx + 1) % agents.length;
      const nextAgent = agents[nextIdx];
      if (nextAgent) session.setActiveAgent(nextAgent.id);
      return;
    }
  });

  // ── Focus mode: paste forwarding ────────────────────────────────

  usePaste((event: PasteEvent) => {
    if (!session.focusMode) return; // Only paste in focus mode

    const agentId = session.activeAgent?.id;
    if (!agentId) return;

    const text = new TextDecoder().decode(event.bytes);
    if (!text) return;

    const pty = getAgentPty(agentId);
    if (!pty) return;

    // Check if child CLI has bracketed paste mode enabled (DECSET 2004)
    const emulator = terminal.getEmulator(agentId);
    const bracketedPaste = emulator ? emulator.getMode(2004) : false;

    if (bracketedPaste) {
      pty.write(`\x1b[200~${text}\x1b[201~`);
    } else {
      pty.write(text);
    }

    // Snap to bottom
    terminal.scrollToBottom(agentId);
    event.preventDefault();
  });

  const value: CommandContextValue = {
    paletteOpen,
    paletteBreadcrumb,
    paletteInputMode,
    paletteCommands,
    confirm,
    toast,
    executeCommand,
    closePalette,
    closeConfirm,
    handleConfirm,
  };

  return (
    <CommandContext.Provider value={value}>
      {props.children}
    </CommandContext.Provider>
  );
}

export function useCommands(): CommandContextValue {
  const ctx = useContext(CommandContext);
  if (!ctx) throw new Error("useCommands must be used within CommandProvider");
  return ctx;
}
