/**
 * Ghostty key encoder adapter for PTY input.
 * Encodes key events using libghostty-vt to preserve modifier semantics.
 */

import type { ITerminalEmulator } from './emulator-interface';
import type { KeyboardEvent, KeyEncoderOptions } from './key-encoder-types';

import { DEFAULT_FALLBACK_OPTIONS, encodeKeyFallback } from './key-encoder-fallback';
import { encodeNativeKey } from './key-encoder-native';

function isLineBreakSequence(sequence?: string): sequence is '\n' | '\r' {
  return sequence === '\n' || sequence === '\r';
}

function isEscPrefixedLinefeed(event: KeyboardEvent): boolean {
  return event.sequence === '\x1b\n' && event.key === 'linefeed' && !event.ctrl && !event.meta;
}

function getModeSafe(emulator: ITerminalEmulator, mode: number): boolean {
  try {
    return emulator.getMode(mode);
  } catch {
    return false;
  }
}

function getEncoderOptions(emulator: ITerminalEmulator): KeyEncoderOptions {
  const keypadApplication = getModeSafe(emulator, 66);
  const ignoreNumlock = getModeSafe(emulator, 1035);

  return {
    cursorKeyApplication: emulator.getCursorKeyMode() === 'application',
    keypadKeyApplication: keypadApplication,
    ignoreKeypadWithNumlock: ignoreNumlock,
    altEscPrefix: true,
    modifyOtherKeysState2: false,
    kittyFlags: emulator.getKittyKeyboardFlags(),
  };
}

function getActionType(event: KeyboardEvent): 'release' | 'other' {
  return event.eventType === 'release' ? 'release' : 'other';
}

export function encodeKeyForEmulator(
  event: KeyboardEvent,
  emulator: ITerminalEmulator | null,
): string {
  const activeEmulator = emulator && !emulator.isDisposed ? emulator : null;
  const options = activeEmulator ? getEncoderOptions(activeEmulator) : DEFAULT_FALLBACK_OPTIONS;
  const actionType = getActionType(event);

  if (actionType !== 'release' && isEscPrefixedLinefeed(event)) {
    return '\n';
  }

  if (
    actionType !== 'release' &&
    isLineBreakSequence(event.sequence) &&
    !event.ctrl &&
    !event.alt &&
    !event.meta
  ) {
    if (!event.shift || options.kittyFlags === 0) {
      return event.sequence;
    }
  }

  return encodeNativeKey(event, options) ?? encodeKeyFallback(event, options);
}
