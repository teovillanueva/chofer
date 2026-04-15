import type { ITerminalEmulator } from '../terminal';
import { createEmulator } from '../terminal';
import { logger } from './logger';

/** Active emulator instances keyed by agent ID */
const activeEmulators = new Map<string, ITerminalEmulator>();

/**
 * Create an emulator for an agent. Called alongside PTY spawn.
 * Uses 10,000 line scrollback limit per user decision.
 */
export function createAgentEmulator(
  agentId: string,
  cols: number,
  rows: number,
): ITerminalEmulator {
  // Dispose existing if somehow still present (safety)
  const existing = activeEmulators.get(agentId);
  if (existing && !existing.isDisposed) {
    existing.dispose();
  }

  const emulator = createEmulator(cols, rows, 10_000);
  activeEmulators.set(agentId, emulator);
  logger.info({ agentId, cols, rows }, 'Emulator created');
  return emulator;
}

/**
 * Get an agent's emulator instance (used by Phase 3 context layer).
 */
export function getAgentEmulator(agentId: string): ITerminalEmulator | undefined {
  return activeEmulators.get(agentId);
}

/**
 * Dispose and remove an agent's emulator.
 */
export function disposeAgentEmulator(agentId: string): void {
  const emulator = activeEmulators.get(agentId);
  if (emulator) {
    if (!emulator.isDisposed) {
      emulator.dispose();
    }
    activeEmulators.delete(agentId);
    logger.info({ agentId }, 'Emulator disposed');
  }
}

/**
 * Dispose all emulators (for exit handlers).
 */
export function disposeAllEmulators(): void {
  const count = activeEmulators.size;
  for (const [, emulator] of activeEmulators) {
    if (!emulator.isDisposed) {
      emulator.dispose();
    }
  }
  activeEmulators.clear();
  logger.info({ count }, 'All emulators disposed');
}
