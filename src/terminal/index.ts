/**
 * Public API for the terminal emulation module.
 */

export { ChoferEmulator, createEmulator } from './emulator.ts';
export type { ITerminalEmulator } from './emulator-interface.ts';
export type {
  TerminalCell,
  TerminalState,
  DirtyTerminalUpdate,
  TerminalScrollState,
  TerminalCursor,
  TerminalModes,
} from './types.ts';
export type { TerminalColors } from './terminal-colors.ts';
export { getDefaultColors, setDetectedColors } from './terminal-colors.ts';
