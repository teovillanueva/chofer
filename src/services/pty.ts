import type { IPty } from "../../native/zig-pty/ts/types";
import { Terminal } from "../../native/zig-pty/ts/terminal";
import type { AgentCommand } from "./types";
import { choferDb } from "./db";
import { logger } from "./logger";
import { createAgentEmulator, getAgentEmulator, disposeAgentEmulator, disposeAllEmulators } from "./emulator";
import { feedData } from "./status-watcher";
import fs from "fs";
import path from "path";

// ── Codex notify script ────────────────────────────────────────────
// Codex's `notify` config runs this script on events like agent-turn-complete.
// The script emits an OSC 777 chofer:// event so our status-watcher picks it up.

const DATA_DIR = path.join(process.env.HOME ?? "~", ".chofer");
const CODEX_NOTIFY_SCRIPT = path.join(DATA_DIR, "codex-notify.sh");

function ensureCodexNotifyScript(): string {
  const script = `#!/bin/sh
# Emitted by chofer — maps Codex notifications to OSC 777 agent events
printf '\\033]777;notify;chofer://agent;{"event":"idle_prompt"}\\007' > /dev/tty 2>/dev/null
`;
  try {
    if (!fs.existsSync(CODEX_NOTIFY_SCRIPT)) {
      fs.writeFileSync(CODEX_NOTIFY_SCRIPT, script, { mode: 0o755 });
    }
  } catch {
    // Non-fatal — codex will work without notifications
  }
  return CODEX_NOTIFY_SCRIPT;
}

function buildCodexConfigArgs(): string[] {
  const notifyScript = ensureCodexNotifyScript();
  return ["-c", `notify=${JSON.stringify([notifyScript])}`, "-c", 'tui.notification_method="osc9"'];
}

export interface SpawnOptions {
  agentId: string;
  command: AgentCommand;
  cwd: string;
  cliSessionId: string;
  cols?: number;
  rows?: number;
  /** When true, resume an existing CLI session instead of creating a new one. */
  resume?: boolean;
}

/** Active PTY instances keyed by agent ID */
const activePtys = new Map<string, IPty>();

/** Captured codex session IDs (from "codex resume <id>" exit message) */
const capturedCodexSessionIds = new Map<string, string>();

/** Callback for when a codex session ID is captured (wired by SessionContext) */
let _onCodexSessionId: ((agentId: string, sessionId: string) => void) | null = null;

export function setOnCodexSessionIdCallback(cb: ((agentId: string, sessionId: string) => void) | null): void {
  _onCodexSessionId = cb;
}

/**
 * Build the --settings JSON with hooks that emit OSC 777 escape sequences.
 * The hooks printf OSC 777 to /dev/tty so Chofer can parse agent status
 * from the raw PTY stream before the emulator strips them.
 */
function buildClaudeHooksSettings(): string {
  const osc = (event: string) => ({
    type: "command" as const,
    command: `printf '\\033]777;notify;chofer://agent;{"event":"${event}"}\\007' > /dev/tty 2>/dev/null`,
  });

  return JSON.stringify({
    hooks: {
      UserPromptSubmit: [{ hooks: [osc("prompt_submit")] }],
      Stop: [{ hooks: [osc("stop")] }],
      Notification: [{ matcher: "idle_prompt", hooks: [osc("idle_prompt")] }],
    },
  });
}

/**
 * Build the command file and args for a given agent command.
 * - claude: `claude --session-id <uuid> --settings <hooks-json>`
 * - codex (new): `codex --cd <path> -c ...`
 * - codex (resume): `codex resume <codex-session-id>`
 */
export function buildCommandArgs(
  command: AgentCommand,
  cliSessionId: string,
  cwd: string,
  resume: boolean,
): { file: string; args: string[] } {
  if (command === "claude") {
    return { file: "claude", args: ["--session-id", cliSessionId, "--settings", buildClaudeHooksSettings()] };
  }
  // Codex: use `codex resume <id>` when we have a captured session ID
  if (resume && cliSessionId) {
    return { file: "codex", args: ["resume", ...buildCodexConfigArgs(), cliSessionId] };
  }
  return { file: "codex", args: ["--cd", cwd, ...buildCodexConfigArgs()] };
}

/**
 * Spawn a PTY process for an agent.
 * Registers the PTY in the active map and sets up exit handling.
 */
export function spawnAgent(options: SpawnOptions): IPty {
  const { agentId, command, cwd, cliSessionId, cols = 80, rows = 24, resume = false } = options;

  const { file, args } = buildCommandArgs(command, cliSessionId, cwd, resume);

  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    CHOFER_AGENT_ID: agentId,
    CHOFER_SESSION_ID: cliSessionId,
    TERM: "xterm-256color",
    COLORTERM: "truecolor",
  };

  const pty = new Terminal(file, args, { cols, rows, cwd, env });

  // Create emulator for this agent and wire PTY output into it
  const emulator = createAgentEmulator(agentId, cols, rows);
  // DIAGNOSTIC: capture first ~2KB of PTY output to debug early exits
  let capturedOutput = "";
  const CAPTURE_LIMIT = 2048;
  pty.onData((data: string) => {
    if (capturedOutput.length < CAPTURE_LIMIT) {
      capturedOutput += data.slice(0, CAPTURE_LIMIT - capturedOutput.length);
    }

    // DEBUG: log PTY data chunks with OSC sequence detection
    logger.debug({ agentId, command, dataLen: data.length }, "PTY data chunk");

    // DEBUG: detect and log any OSC sequences in raw data
    const oscRegex = /\x1b\](\d+);([^\x07\x1b]*?)(?:\x07|\x1b\\)/g;
    const oscs: string[] = [];
    let oscMatch;
    while ((oscMatch = oscRegex.exec(data)) !== null) {
      oscs.push(`OSC ${oscMatch[1]}: ${oscMatch[2]?.slice(0, 100)}`);
    }
    if (oscs.length > 0) {
      logger.info({ agentId, command, oscs }, "OSC sequences detected in PTY data");
    }

    // Capture codex session ID from output (e.g. "codex resume 019d...")
    if (command === "codex") {
      const resumeMatch = data.match(/codex resume ([0-9a-f-]+)/i);
      if (resumeMatch?.[1]) {
        capturedCodexSessionIds.set(agentId, resumeMatch[1]);
        logger.info({ agentId, codexSessionId: resumeMatch[1] }, "Captured codex session ID for resume");
      }
    }

    // Parse status events before emulator strips them
    feedData(agentId, data, command);
    if (!emulator.isDisposed) {
      emulator.write(data);
    }
  });

  activePtys.set(agentId, pty);

  pty.onExit(() => {
    activePtys.delete(agentId);
    disposeAgentEmulator(agentId);
    choferDb.updateAgentStatus(agentId, "stopped");
    choferDb.updateAgentPid(agentId, null);

    // Save captured codex session ID for future resume
    const capturedCodexId = capturedCodexSessionIds.get(agentId);
    if (capturedCodexId) {
      choferDb.updateAgentCliSessionId(agentId, capturedCodexId);
      _onCodexSessionId?.(agentId, capturedCodexId);
      capturedCodexSessionIds.delete(agentId);
      logger.info({ agentId, codexSessionId: capturedCodexId }, "Saved codex session ID for resume");
    }

    // Strip ANSI escape sequences for readable output in log
    const cleanOutput = capturedOutput.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "").trim();
    logger.info({ agentId, pid: pty.pid, output: cleanOutput.slice(0, 500) }, "PTY exited");
  });

  logger.info({ agentId, command, pid: pty.pid, cwd, resume, cliArgs: args }, "PTY spawned");

  return pty;
}

/**
 * Kill an agent's PTY with SIGTERM -> SIGKILL escalation.
 * Removes from the active map immediately to prevent double-kill.
 */
export function killAgent(agentId: string): void {
  const pty = activePtys.get(agentId);
  if (!pty) return;

  // Remove from map immediately to prevent double-kill
  activePtys.delete(agentId);
  disposeAgentEmulator(agentId);

  const pid = pty.pid;
  pty.kill("SIGTERM");

  // Fallback: if process is still alive after 3s, SIGKILL directly
  setTimeout(() => {
    try {
      process.kill(pid, 0); // Check if alive
      process.kill(pid, "SIGKILL");
    } catch {
      // Process already dead -- expected
    }
  }, 3000);

  logger.info({ agentId }, "PTY killed");
}

/**
 * Kill all active PTYs synchronously (for exit handlers).
 * Intentionally synchronous because it runs in SIGINT/SIGTERM handlers.
 */
export function killAllAgents(): void {
  const count = activePtys.size;
  for (const [, pty] of activePtys) {
    pty.kill("SIGKILL");
  }
  activePtys.clear();
  disposeAllEmulators();
  logger.info({ count }, "All PTYs killed");
}

/**
 * Returns the active PTY for an agent (used by later phases for data/input).
 */
export function getAgentPty(agentId: string): IPty | undefined {
  return activePtys.get(agentId);
}

/**
 * Resize an agent's PTY and emulator to match the container dimensions.
 */
export function resizeAgent(agentId: string, cols: number, rows: number): void {
  const pty = activePtys.get(agentId);
  if (pty && (pty.cols !== cols || pty.rows !== rows)) {
    pty.resize(cols, rows);
  }

  const emulator = getAgentEmulator(agentId);
  if (emulator && !emulator.isDisposed) {
    emulator.resize(cols, rows);
  }
}

/**
 * Scan DB for agents with stored PIDs and kill orphaned processes from previous crash.
 * Uses SIGKILL to ensure processes die immediately before we attempt to resume agents.
 */
export function cleanupOrphans(): void {
  const { sessions } = choferDb.loadAll();
  let orphanCount = 0;

  for (const session of sessions) {
    for (const agent of session.agents) {
      if (agent.pid != null) {
        let alive = false;
        try {
          process.kill(agent.pid, 0);
          alive = true;
        } catch {
          // Process not alive
        }

        if (alive) {
          try {
            process.kill(agent.pid, "SIGKILL");
          } catch {
            // Failed to send signal
          }
          orphanCount++;
        }

        // Clear PID and set status to stopped in DB regardless
        choferDb.updateAgentStatus(agent.id, "stopped");
        choferDb.updateAgentPid(agent.id, null);
      }
    }
  }

  if (orphanCount > 0) {
    logger.info({ orphanCount }, "Cleaned up orphaned agent processes");
  }
}
