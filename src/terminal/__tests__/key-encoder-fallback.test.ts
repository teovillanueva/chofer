import { describe, expect, it } from 'bun:test';

import { encodeKeyFallback, DEFAULT_FALLBACK_OPTIONS } from '../key-encoder-fallback';
import type { KeyboardEvent } from '../key-encoder-types';
import type { KeyEncoderOptions } from '../key-encoder-types';

function makeEvent(overrides: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    key: '',
    ctrl: false,
    alt: false,
    shift: false,
    meta: false,
    eventType: 'press',
    ...overrides,
  };
}

const normalOpts = DEFAULT_FALLBACK_OPTIONS;

const appOpts: KeyEncoderOptions = {
  ...DEFAULT_FALLBACK_OPTIONS,
  cursorKeyApplication: true,
};

describe('encodeKeyFallback', () => {
  describe('Ctrl sequences', () => {
    it('encodes Ctrl+C as \\x03', () => {
      const result = encodeKeyFallback(makeEvent({ key: 'c', ctrl: true }), normalOpts);
      expect(result).toBe('\x03');
    });

    it('encodes Ctrl+A as \\x01', () => {
      const result = encodeKeyFallback(makeEvent({ key: 'a', ctrl: true }), normalOpts);
      expect(result).toBe('\x01');
    });

    it('encodes Ctrl+Z as \\x1a', () => {
      const result = encodeKeyFallback(makeEvent({ key: 'z', ctrl: true }), normalOpts);
      expect(result).toBe('\x1a');
    });

    it('encodes Ctrl+[ as ESC (\\x1b)', () => {
      const result = encodeKeyFallback(makeEvent({ key: '[', ctrl: true }), normalOpts);
      expect(result).toBe('\x1b');
    });
  });

  describe('arrow keys in normal mode', () => {
    it('encodes Up as \\x1b[A', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'up' }), normalOpts)).toBe('\x1b[A');
    });

    it('encodes Down as \\x1b[B', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'down' }), normalOpts)).toBe('\x1b[B');
    });

    it('encodes Right as \\x1b[C', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'right' }), normalOpts)).toBe('\x1b[C');
    });

    it('encodes Left as \\x1b[D', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'left' }), normalOpts)).toBe('\x1b[D');
    });
  });

  describe('arrow keys in application mode', () => {
    it('encodes Up as \\x1bOA', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'up' }), appOpts)).toBe('\x1bOA');
    });

    it('encodes Down as \\x1bOB', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'down' }), appOpts)).toBe('\x1bOB');
    });

    it('encodes Right as \\x1bOC', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'right' }), appOpts)).toBe('\x1bOC');
    });

    it('encodes Left as \\x1bOD', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'left' }), appOpts)).toBe('\x1bOD');
    });
  });

  describe('special keys', () => {
    it('encodes Tab as \\t', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'tab' }), normalOpts)).toBe('\t');
    });

    it('encodes Backspace as \\x7f', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'backspace' }), normalOpts)).toBe('\x7f');
    });

    it('encodes Escape as \\x1b', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'escape' }), normalOpts)).toBe('\x1b');
    });

    it('encodes Insert as \\x1b[2~', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'insert' }), normalOpts)).toBe('\x1b[2~');
    });

    it('encodes Delete as \\x1b[3~', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'delete' }), normalOpts)).toBe('\x1b[3~');
    });

    it('encodes PageUp as \\x1b[5~', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'pageup' }), normalOpts)).toBe('\x1b[5~');
    });

    it('encodes PageDown as \\x1b[6~', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'pagedown' }), normalOpts)).toBe('\x1b[6~');
    });

    it('encodes page_up as \\x1b[5~', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'page_up' }), normalOpts)).toBe('\x1b[5~');
    });

    it('encodes page_down as \\x1b[6~', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'page_down' }), normalOpts)).toBe('\x1b[6~');
    });
  });

  describe('Home/End in normal and application modes', () => {
    it('encodes Home in normal mode as \\x1b[H', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'home' }), normalOpts)).toBe('\x1b[H');
    });

    it('encodes End in normal mode as \\x1b[F', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'end' }), normalOpts)).toBe('\x1b[F');
    });

    it('encodes Home in application mode as \\x1bOH', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'home' }), appOpts)).toBe('\x1bOH');
    });

    it('encodes End in application mode as \\x1bOF', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'end' }), appOpts)).toBe('\x1bOF');
    });
  });

  describe('printable characters', () => {
    it('passes through printable sequence', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'a', sequence: 'a' }), normalOpts)).toBe('a');
    });

    it('passes through uppercase letter', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'A', sequence: 'A', shift: true }), normalOpts)).toBe('A');
    });

    it('passes through special character sequence', () => {
      expect(encodeKeyFallback(makeEvent({ key: '!', sequence: '!' }), normalOpts)).toBe('!');
    });
  });

  describe('Alt prefix', () => {
    it('adds ESC prefix for Alt+a', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'a', sequence: 'a', alt: true }), normalOpts)).toBe('\x1ba');
    });

    it('adds ESC prefix for Alt+Ctrl+c', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'c', ctrl: true, alt: true }), normalOpts)).toBe('\x1b\x03');
    });

    it('adds ESC prefix for Alt+Up', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'up', alt: true }), normalOpts)).toBe('\x1b\x1b[A');
    });
  });

  describe('release events', () => {
    it('returns empty string for release events', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'a', eventType: 'release' }), normalOpts)).toBe('');
    });

    it('returns empty string for special key release', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'up', eventType: 'release' }), normalOpts)).toBe('');
    });

    it('returns empty string for Ctrl+C release', () => {
      expect(encodeKeyFallback(makeEvent({ key: 'c', ctrl: true, eventType: 'release' }), normalOpts)).toBe('');
    });
  });
});
