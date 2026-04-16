/**
 * Types for the key encoding pipeline.
 *
 * KeyEncoderOptions control mode-aware encoding behavior.
 * KeyboardEvent is the normalized input event shape expected by encoders.
 */

export interface KeyEncoderOptions {
  cursorKeyApplication: boolean;
  keypadKeyApplication: boolean;
  ignoreKeypadWithNumlock: boolean;
  altEscPrefix: boolean;
  modifyOtherKeysState2: boolean;
  kittyFlags: number;
}

export type KeyboardEventType = 'press' | 'repeat' | 'release';

export interface KeyboardEvent {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  sequence?: string;
  baseCode?: number;
  eventType?: KeyboardEventType;
  repeated?: boolean;
}
