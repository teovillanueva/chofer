---
phase: 05-input-forwarding
verified: 2026-04-15T23:30:00Z
status: passed
score: 15/15 must-haves verified
re_verification: false
---

# Phase 5: Input Forwarding Verification Report

**Phase Goal:** Keyboard input routes to focused agent with correct encoding for interactive CLIs
**Verified:** 2026-04-15T23:30:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

#### Plan 01 Truths (Key Encoding Infrastructure)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Key events can be encoded to correct VT escape sequences for PTY stdin | ✓ VERIFIED | `encodeKeyForEmulator()` adapter exists, uses native + fallback dual-path strategy |
| 2 | Special keys (arrows, Ctrl+C, Tab, Backspace, F-keys) produce correct VT sequences | ✓ VERIFIED | 34/34 fallback encoder tests pass, verifying Ctrl sequences, arrows in both cursor modes, Tab (\t), Backspace (\x7f), escape sequences |
| 3 | Arrow keys respect DECCKM cursor key mode (normal vs application) | ✓ VERIFIED | Tests verify `cursorKeyApplication:false` → `\x1b[A` and `cursorKeyApplication:true` → `\x1bOA` for Up arrow |
| 4 | Fallback encoder covers common keys when native encoder is unavailable | ✓ VERIFIED | `encodeKeyFallback()` handles Ctrl, arrows, special keys, printable text, Alt prefix, release events (34 test cases) |
| 5 | Native Ghostty encoder handles all edge cases including kitty protocol | ✓ VERIFIED | `GhosttyKeyEncoder` class uses FFI to query kitty flags, sets mode options, handles consumed mods and unshifted codepoints |

#### Plan 02 Truths (Focus Mode & Input Forwarding)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | User can press Enter to focus into agent terminal and type characters that appear in the agent PTY | ✓ VERIFIED | `classifyKeyAction()` returns 'enter-focus' for Enter with running agent; `forwardKeyToPty()` encodes and writes to PTY |
| 2 | User can press Ctrl+Escape to exit focus mode and return to Chofer navigation | ✓ VERIFIED | `classifyKeyAction()` returns 'exit-focus' for Ctrl+Escape when focused; `exitFocusMode()` sets `focusMode: false` |
| 3 | When focused, ALL keys are forwarded to PTY except Ctrl+Escape | ✓ VERIFIED | Tests confirm Ctrl+K, Ctrl+C, arrows, 'a' all return 'forward-to-pty' when focused; only Ctrl+Escape exits |
| 4 | When unfocused, Chofer shortcuts (Ctrl+K, Alt+arrows, etc.) work normally | ✓ VERIFIED | `classifyKeyAction()` returns 'passthrough' for Ctrl+K when unfocused; navigation shortcuts active on lines 300-343 |
| 5 | Typing while scrolled up snaps viewport to bottom | ✓ VERIFIED | `forwardKeyToPty()` calls `terminal.scrollToBottom(agentId)` before encoding (line 115) |
| 6 | Content panel has cyan border when in focus mode | ✓ VERIFIED | `ContentArea.tsx` line 22: `borderColor={session.focusMode ? "cyan" : "gray"}` |
| 7 | Status bar shows FOCUSED indicator when in focus mode | ✓ VERIFIED | `StatusBar.tsx` lines 27-41: `<Show when={session.focusMode}>` displays " FOCUSED " in cyan with "Ctrl+Esc to exit" hint |
| 8 | Cursor overlay is removed from cell renderer | ✓ VERIFIED | `cell-renderer.ts` no longer contains cursor overlay logic (removed lines 87-95, WHITE import removed) |
| 9 | Paste in focus mode wraps with bracketed paste sequences when emulator has mode 2004 enabled | ✓ VERIFIED | `CommandContext.tsx` lines 360-368: checks `emulator.getMode(2004)`, wraps with `\x1b[200~...\x1b[201~` when enabled |
| 10 | Focus mode auto-exits when active agent changes (tab switch, agent removal, session switch) | ✓ VERIFIED | `SessionContext.tsx` calls `setState('focusMode', false)` in `setActiveAgent` (245), `removeAgent` (222), `setActiveSession` (139), `deselect` (145), `onExit` callback (179) |

**Score:** 15/15 truths verified

### Required Artifacts

#### Plan 01 Artifacts (Key Encoding)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/terminal/key-encoder-types.ts` | KeyEncoderOptions interface | ✓ VERIFIED | Exports `KeyEncoderOptions` (6 fields), `KeyboardEvent`, `KeyboardEventType` |
| `src/terminal/key-encoder-fallback.ts` | Conservative TypeScript fallback key encoder | ✓ VERIFIED | Exports `encodeKeyFallback`, `DEFAULT_FALLBACK_OPTIONS`; handles Ctrl, special keys, cursor mode, Alt prefix |
| `src/terminal/key-encoder-native.ts` | Native Ghostty FFI key encoder | ✓ VERIFIED | Exports `encodeNativeKey`; `GhosttyKeyEncoder` class with 359 lines, uses FFI symbols, handles kitty protocol |
| `src/terminal/key-encoder.ts` | Adapter function combining native + fallback | ✓ VERIFIED | Exports `encodeKeyForEmulator`; queries emulator mode state, tries native first, falls back to TypeScript |
| `src/terminal/ffi.ts` | FFI symbol declarations for key encoder + key event | ✓ VERIFIED | Contains 13 key encoding symbols (lines 185-237): `ghostty_key_encoder_new`, `ghostty_key_event_set_action`, etc. |
| `src/terminal/emulator-interface.ts` | Extended ITerminalEmulator with getKittyKeyboardFlags and getMode | ✓ VERIFIED | Lines 61-64: `getKittyKeyboardFlags(): number` and `getMode(mode: number): boolean` methods added |

#### Plan 02 Artifacts (Focus Mode & UI)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/contexts/SessionContext.tsx` | focusMode signal with enter/exit/auto-exit | ✓ VERIFIED | `focusMode: boolean` in state (line 29), `enterFocusMode`/`exitFocusMode` methods (263-274), auto-exit on 5 paths |
| `src/commands/CommandContext.tsx` | Focus mode gate in keyboard handler, key forwarding to PTY, paste handler | ✓ VERIFIED | `classifyKeyAction()` pure function (19-35), `forwardKeyToPty()` (110-123), focus gate at top of handler (226-254), paste handler (348-373) |
| `src/commands/__tests__/focus-mode.test.ts` | Unit tests for focus mode toggle logic and shortcut gating | ✓ VERIFIED | 16 tests for `classifyKeyAction()` covering all branches, key encoding integration tests (16/16 passing) |
| `src/components/ContentArea.tsx` | Cyan border when focused | ✓ VERIFIED | Line 22: reactive `borderColor={session.focusMode ? "cyan" : "gray"}` |
| `src/components/StatusBar.tsx` | Focus mode indicator | ✓ VERIFIED | Lines 27-41: `<Show when={session.focusMode}>` with " FOCUSED " text and exit hint |
| `src/lib/cell-renderer.ts` | Cell rendering without cursor overlay | ✓ VERIFIED | Cursor overlay block removed (lines 87-95 deleted), WHITE import removed, tests updated |

### Key Link Verification

#### Plan 01 Key Links (Encoding Wiring)

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| `key-encoder-native.ts` | `ffi.ts` | FFI symbol calls | ✓ WIRED | Lines 147, 183, 213, 227 call `ghostty.symbols.ghostty_key_encoder_*` |
| `key-encoder.ts` | `emulator-interface.ts` | getEncoderOptions queries emulator mode state | ✓ WIRED | Lines 22, 33, 38 call `emulator.getMode()`, `getCursorKeyMode()`, `getKittyKeyboardFlags()` |
| `key-encoder.ts` | `key-encoder-native.ts` | encodeNativeKey as primary encoder | ✓ WIRED | Line 70: `encodeNativeKey(event, options) ?? ...` (tries native first) |
| `key-encoder.ts` | `key-encoder-fallback.ts` | encodeKeyFallback as fallback when native unavailable | ✓ WIRED | Line 70: `... ?? encodeKeyFallback(event, options)` (fallback path) |

#### Plan 02 Key Links (Focus Mode Wiring)

| From | To | Via | Status | Details |
|------|----|----|--------|---------|
| `CommandContext.tsx` | `key-encoder.ts` | encodeKeyForEmulator to encode keys before PTY write | ✓ WIRED | Line 118: `encodeKeyForEmulator(adaptKeyEvent(e), emulator)` |
| `CommandContext.tsx` | `pty.ts` | getAgentPty().write() to forward encoded input | ✓ WIRED | Lines 120-121: `getAgentPty(agentId); pty?.write(encoded)` |
| `CommandContext.tsx` | `SessionContext.tsx` | focusMode signal gates shortcut processing | ✓ WIRED | Lines 228, 349: `session.focusMode` checked in handler and paste |
| `CommandContext.tsx` | `TerminalContext.tsx` | scrollToBottom on key input, getEmulator for encoder options | ✓ WIRED | Lines 115, 117, 361, 371: `terminal.scrollToBottom()`, `terminal.getEmulator()` |
| `ContentArea.tsx` | `SessionContext.tsx` | borderColor reactive to focusMode | ✓ WIRED | Line 22: `session.focusMode ? "cyan" : "gray"` (reactive) |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| **INPT-01** | 05-02 | User can type into the focused agent's terminal (keyboard input forwarded to PTY) | ✓ SATISFIED | `forwardKeyToPty()` encodes keys via `encodeKeyForEmulator()` and writes to PTY via `getAgentPty().write()`. Enter enters focus mode, typing forwards all keys except Ctrl+Escape. Tests verify logic. |
| **INPT-02** | 05-01 | Special keys (Ctrl+C, arrows, etc.) are correctly encoded and forwarded to PTY | ✓ SATISFIED | Dual-path encoder with native Ghostty FFI + TypeScript fallback. 34 unit tests verify Ctrl sequences (\x03 for Ctrl+C), arrow keys in both cursor modes (\x1b[A vs \x1bOA), Tab (\t), Backspace (\x7f), Escape (\x1b), Insert/Delete/PageUp/PageDown, F-keys. |
| **INPT-03** | 05-02 | TUI shortcuts (Ctrl+K, Alt+arrows) are intercepted before reaching the PTY | ✓ SATISFIED | Focus mode gate is FIRST check in keyboard handler (line 226). When unfocused, `classifyKeyAction()` returns 'passthrough' → normal shortcut processing. When focused, only Ctrl+Escape intercepts; all other keys forward to PTY. Tests verify Ctrl+K returns 'passthrough' when unfocused, 'forward-to-pty' when focused. |

**Coverage:** 3/3 Phase 5 requirements satisfied (INPT-01, INPT-02, INPT-03)

### Anti-Patterns Found

**None detected.** No TODO/FIXME comments, no placeholder implementations, no empty returns, no console.log-only implementations in modified files.

Scanned files:
- `src/terminal/key-encoder-types.ts` (30 lines)
- `src/terminal/key-encoder-fallback.ts` (113 lines)
- `src/terminal/key-encoder-native.ts` (395 lines)
- `src/terminal/key-encoder.ts` (72 lines)
- `src/terminal/ffi.ts` (239 lines, 13 new FFI symbols)
- `src/terminal/emulator-interface.ts` (72 lines, 2 new methods)
- `src/contexts/SessionContext.tsx` (323 lines, focus mode state + 5 auto-exit paths)
- `src/commands/CommandContext.tsx` (400 lines, focus gate + forwarding + paste)
- `src/components/ContentArea.tsx` (61 lines, reactive cyan border)
- `src/components/StatusBar.tsx` (45 lines, FOCUSED indicator)
- `src/lib/cell-renderer.ts` (108 lines, cursor overlay removed)

All implementations are substantive and production-ready.

### Human Verification Required

#### 1. Visual Focus Mode Feedback

**Test:** Create an agent, press Enter to focus
**Expected:** Content area border changes from gray to cyan, status bar shows " FOCUSED | Ctrl+Esc to exit " in cyan
**Why human:** Visual appearance verification requires rendering, can't be verified programmatically

#### 2. Interactive Key Forwarding

**Test:** In focus mode, run `python3` or `vim` in the agent terminal, type characters and use arrow keys
**Expected:** Characters appear in the agent's CLI exactly as typed, arrow keys navigate correctly (e.g., in vim), Ctrl+C sends interrupt signal
**Why human:** Requires real PTY interaction with interactive CLI, verifying end-to-end encoding correctness with mode-aware behavior

#### 3. Focus Mode Exit

**Test:** While in focus mode, press Ctrl+Escape
**Expected:** Border returns to gray, status bar shows normal shortcut hints, TUI shortcuts (Ctrl+K, Alt+arrows) work again
**Why human:** Multi-step interaction flow with visual and behavioral changes

#### 4. Bracketed Paste

**Test:** Run a CLI that supports bracketed paste (e.g., `bash`, `zsh`, `python3 REPL`), paste multi-line text while in focus mode
**Expected:** Text is pasted as a single block without executing line-by-line (bracketed paste wraps prevent premature execution)
**Why human:** Requires detecting emulator mode 2004 state change and verifying paste behavior with real CLI

#### 5. Auto-Exit on Agent Change

**Test:** Enter focus mode, then press Alt+Right to switch to another agent
**Expected:** Border immediately returns to gray, status bar updates, focus mode exits automatically
**Why human:** Verifying auto-exit triggers correctly across multiple state change paths

#### 6. Cursor Rendering

**Test:** Compare agent terminal cursor appearance before and after Phase 5
**Expected:** Cursor is rendered by the agent's CLI itself (via VT sequences), not by Chofer's cell renderer overlay
**Why human:** Visual verification of cursor rendering source

---

## Overall Status: PASSED

**All must-haves verified.** Phase 5 goal achieved.

### Summary

Phase 5 successfully delivers keyboard input routing to focused agents with correct VT encoding for interactive CLIs:

**Key Encoding Infrastructure (Plan 01):**
- ✓ Dual-path encoder: native Ghostty FFI + TypeScript fallback
- ✓ Mode-aware encoding: DECCKM cursor mode, kitty keyboard protocol flags, bracketed paste
- ✓ 34 unit tests verify VT sequence correctness for all key categories
- ✓ Extended ITerminalEmulator interface with `getKittyKeyboardFlags()` and `getMode()`
- ✓ 13 new FFI symbols for key encoding

**Focus Mode & Input Forwarding (Plan 02):**
- ✓ Enter to focus, Ctrl+Escape to exit
- ✓ Focus mode gate intercepts keys BEFORE shortcut processing
- ✓ All keys forward to PTY when focused (except Ctrl+Escape)
- ✓ TUI shortcuts work normally when unfocused
- ✓ Paste wraps with bracketed paste sequences when emulator mode 2004 enabled
- ✓ Visual feedback: cyan border + FOCUSED status indicator
- ✓ Auto-exit on agent/session changes (5 paths)
- ✓ Cursor overlay removed (agents render own cursor)
- ✓ 16 unit tests for focus mode logic
- ✓ classifyKeyAction pure function enables testable shortcut gating

**Test Coverage:**
- 34/34 key encoding fallback tests passing
- 16/16 focus mode tests passing
- 87/87 chofer test suite passing (excluding openmux reference tests)
- 0 new TypeScript errors in `src/`

**Requirements:**
- ✓ INPT-01: Type into focused agent (keyboard forwarding)
- ✓ INPT-02: Special keys correctly encoded (Ctrl+C, arrows, Tab, etc.)
- ✓ INPT-03: TUI shortcuts intercepted before PTY

**No gaps found.** All truths verified, all artifacts substantive and wired, all requirements satisfied. Ready to proceed to Phase 6 (Lifecycle Management).

---

_Verified: 2026-04-15T23:30:00Z_
_Verifier: Claude (gsd-verifier)_
