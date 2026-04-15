import type { IPty } from "../../native/zig-pty/ts/types";
import { Terminal } from "../../native/zig-pty/ts/terminal";
import type { AgentCommand } from "./types";
import { choferDb } from "./db";
import { logger } from "./logger";
import { createAgentEmulator, disposeAgentEmulator, disposeAllEmulators } from "./emulator";

export interface SpawnOptions {
  agentId: string;
  command: AgentCommand;
  cwd: string;
  cliSessionId: string;
  cols?: number;
  rows?: number;
}

/** Active PTY instances keyed by agent ID */
const activePtys = new Map<string, IPty>();

/**
 * Build the command file and args for a given agent command.
 * - claude: `claude --session-id <uuid>`
 * - codex: `codex --cd <path>` (codex does NOT support --session-id)
 */
function buildCommandArgs(
  command: AgentCommand,
  cliSessionId: string,
  cwd: string,
): { file: string; args: string[] } {
  if (command === "claude") {
    return { file: "claude", args: ["--session-id", cliSessionId] };
  }
  return { file: "codex", args: ["--cd", cwd] };
}

/**
 * Spawn a PTY process for an agent.
 * Registers the PTY in the active map and sets up exit handling.
 */
export function spawnAgent(options: SpawnOptions): IPty {
  const { agentId, command, cwd, cliSessionId, cols = 80, rows = 24 } = options;

  const { file, args } = buildCommandArgs(command, cliSessionId, cwd);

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
  pty.onData((data: string) => {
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
    logger.info({ agentId, pid: pty.pid }, "PTY exited");
  });

  logger.info({ agentId, command, pid: pty.pid, cwd }, "PTY spawned");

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
    pty.kill();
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
 * Scan DB for agents with stored PIDs and kill orphaned processes from previous crash.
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
            process.kill(agent.pid, "SIGTERM");
          } catch {
            // Failed to send signal
          }

          // Schedule SIGKILL after 3s
          const pid = agent.pid;
          setTimeout(() => {
            try {
              process.kill(pid, 0);
              process.kill(pid, "SIGKILL");
            } catch {
              // Already dead
            }
          }, 3000);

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
