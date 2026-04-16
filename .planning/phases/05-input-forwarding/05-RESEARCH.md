# Phase 5: Input Forwarding - Research

**Researched:** 2026-04-15
**Domain:** Terminal keyboard input encoding, focus mode state management, PTY stdin forwarding
**Confidence:** HIGH

## Summary

Phase 5 routes keyboard input from the user's terminal to the focused agent's PTY with correct VT encoding. The architecture follows a two-state focus model: unfocused (Chofer navigation) and focused (all input forwarded to PTY). The primary challenge is correctly encoding key events using the Ghostty native key encoder (already compiled into libghostty-vt.dylib but not yet wired with FFI bindings in TypeScript) while respecting emulator mode state (cursor key mode, kitty keyboard flags, bracketed paste mode).

The openmux reference implementation provides a proven dual-path encoding strategy: native Ghostty encoder with a conservative TypeScript fallback. All the native Zig code for key encoding (key_encode.zig, key_event.zig) is already compiled into the libghostty-vt.dylib shared library and exported via main.zig. The TypeScript FFI bindings for these symbols need to be added to `src/terminal/ffi.ts`, and the encoder adapter pattern from openmux can be adapted directly.

**Primary recommendation:** Port the openmux key-encoder module (native.ts + fallback.ts + types.ts + key-encoder.ts) into Chofer's `src/terminal/` directory, add the missing FFI symbol declarations, and implement a focus mode signal in SessionContext that gates the CommandContext keyboard handler.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Two states: **unfocused** (Chofer navigation) and **focused** (all input goes to PTY)
- **Enter** to focus into the active agent's terminal
- **Ctrl+Escape** to exit focus mode (return to Chofer navigation)
- When unfocused, Chofer shortcuts work as-is (Ctrl+K palette, Alt+arrows nav, Alt+1-9 tabs, Ctrl+G git, Ctrl+B sidebar, etc.)
- When focused, ALL keys forwarded to PTY -- Chofer intercepts nothing except Ctrl+Escape
- **Cyan border** on the content panel when in focus mode
- **Status bar** shows "FOCUSED -- Ctrl+Esc to exit" hint while focused
- **Remove Phase 4 cursor overlay** -- the reverse-video block cursor is redundant because agent CLIs render their own cursor via VT sequences
- No cursor overlay in either focused or unfocused state
- Typing while scrolled up **snaps to bottom** automatically
- **Bracketed paste** supported -- wrap with `\e[200~` ... `\e[201~` when emulator has DECSET 2004 enabled
- Paste only works in **focus mode**

### Claude's Discretion
- Key encoding implementation (native Ghostty encoder via FFI vs TypeScript fallback -- openmux has both patterns)
- Scroll key behavior in focus mode (whether Shift+PageUp/Down are intercepted for Chofer scrollback or forwarded to PTY)
- How to detect and respect bracketed paste mode from emulator state
- Status bar layout changes for focus indicator
- Whether Enter on an agent with no PTY (stopped/error state) attempts to focus or shows a message

### Deferred Ideas (OUT OF SCOPE)
- None
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| INPT-01 | User can type into the focused agent's terminal (keyboard input forwarded to PTY) | Focus mode signal + key encoder + `pty.write()` path fully researched. openmux pattern proven. |
| INPT-02 | Special keys (Ctrl+C, arrows, etc.) are correctly encoded and forwarded to PTY | Native Ghostty key encoder + fallback encoder both documented. Mode-aware encoding (DECCKM, kitty flags) covered. |
| INPT-03 | TUI shortcuts (Ctrl+K, Alt+arrows) are intercepted before reaching the PTY | Focus mode gate in CommandContext keyboard handler. Only Ctrl+Escape bypasses focus. |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| libghostty-vt (native) | pinned commit 79a470d | Key encoding via ghostty_key_encoder_* and ghostty_key_event_* FFI symbols | Already compiled and exported; proven accuracy for VT key encoding including kitty protocol |
| @opentui/core KeyEvent | current | Keyboard event type with name, ctrl, shift, option, meta, sequence, raw, eventType | Already used in CommandContext; provides all fields needed for key encoding |
| @opentui/solid useKeyboard | current | Global keyboard hook with press/release/repeat events | Already used in CommandContext for shortcut handling |
| @opentui/solid usePaste | current | Global paste event hook providing PasteEvent with bytes | Available for intercepting paste events in focus mode |
| solid-js createSignal | current | Focus mode reactive state | Consistent with existing patterns (sidebarVisible, gitPanelVisible) |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| bun:ffi | built-in | FFI for ghostty key encoder/event symbols | Adding key_encoder and key_event symbol declarations to ffi.ts |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Native Ghostty encoder | TypeScript-only fallback | Fallback is simpler but lacks kitty protocol, mode-aware encoding; native is more correct for interactive CLIs like vim |
| Both (dual-path) | Native only | Dual-path is safer: fallback handles startup race, native unavailability; openmux uses this pattern successfully |

**No additional npm packages needed.** All dependencies are already present.

## Architecture Patterns

### Recommended Project Structure
```
src/
  terminal/
    key-encoder.ts          # Main adapter: encodeKeyForEmulator()
    key-encoder-native.ts   # Native Ghostty FFI encoder class
    key-encoder-fallback.ts # Conservative TypeScript fallback
    key-encoder-types.ts    # KeyEncoderOptions interface
    ffi.ts                  # MODIFIED: add key_encoder + key_event FFI symbols
    emulator-interface.ts   # MODIFIED: add getKittyKeyboardFlags(), getMode()
    emulator.ts             # MODIFIED: expose getKittyKeyboardFlags(), getMode()
    native-terminal.ts      # Already has getMode(); add getKittyKeyboardFlags()
  contexts/
    SessionContext.tsx      # MODIFIED: add focusMode signal
    TerminalContext.tsx      # MODIFIED: (no changes needed for this phase)
  commands/
    CommandContext.tsx       # MODIFIED: focus mode gate in keyboard handler
  components/
    ContentArea.tsx          # MODIFIED: cyan border when focused
    StatusBar.tsx            # MODIFIED: focus mode indicator
    TerminalView.tsx         # MODIFIED: remove cursor overlay
  services/
    pty.ts                  # Existing: getAgentPty().write() is the target
```

### Pattern 1: Focus Mode Gate
**What:** A boolean signal that gates ALL keyboard handling in CommandContext
**When to use:** Every keyboard event must check this before processing shortcuts
**Example:**
```typescript
// In SessionContext: add focus mode state
const [focusMode, setFocusMode] = createSignal(false);

// In CommandContext keyboard handler:
useOpenTUIKeyboard((e: KeyEvent) => {
  // Focus mode: only Ctrl+Escape exits
  if (focusMode()) {
    if (e.ctrl && e.name === 'escape') {
      e.preventDefault();
      setFocusMode(false);
      return;
    }
    // Forward ALL other keys to PTY
    forwardKeyToPty(e);
    e.preventDefault();
    return;
  }

  // Unfocused: Enter to focus into agent terminal
  if (e.name === 'return' && activeAgent && activeAgent.status === 'running') {
    e.preventDefault();
    setFocusMode(true);
    return;
  }

  // Normal shortcut handling follows...
});
```

### Pattern 2: Key Encoding Pipeline
**What:** Convert @opentui KeyEvent to VT escape sequences using mode-aware encoding
**When to use:** Every key forwarded to PTY must be encoded
**Example:**
```typescript
// Adapter function matching openmux pattern
function encodeKeyForEmulator(
  event: KeyboardEvent,
  emulator: ITerminalEmulator | null
): string {
  const options = emulator ? getEncoderOptions(emulator) : DEFAULT_FALLBACK_OPTIONS;

  // Handle line breaks specially
  if (isLineBreakSequence(event.sequence) && !event.ctrl && !event.alt) {
    return event.sequence;
  }

  // Try native encoder, fall back to TypeScript
  return encodeNativeKey(event, options) ?? encodeKeyFallback(event, options);
}

// Forward to PTY
function forwardKeyToPty(e: KeyEvent) {
  const agentId = activeAgent?.id;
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
```

### Pattern 3: KeyEvent Adaptation
**What:** Map @opentui/core KeyEvent to the KeyboardEvent interface expected by the encoder
**When to use:** Bridge between OpenTUI's event format and the encoder's expected format
**Example:**
```typescript
// @opentui/core KeyEvent has: name, ctrl, meta, shift, option, sequence, raw, eventType, source, code
// Encoder expects: key, ctrl, alt, shift, meta, sequence, baseCode, eventType

function adaptKeyEvent(e: KeyEvent): KeyboardEvent {
  return {
    key: e.name,
    ctrl: e.ctrl,
    alt: e.option,     // OpenTUI uses 'option' for Alt on macOS
    shift: e.shift,
    meta: e.meta,
    sequence: e.sequence,
    eventType: e.eventType as 'press' | 'repeat' | 'release',
  };
}
```

### Pattern 4: Bracketed Paste Forwarding
**What:** Detect paste events via `usePaste`, check if emulator has mode 2004 enabled, wrap content appropriately
**When to use:** When user pastes text while in focus mode
**Example:**
```typescript
// Using @opentui/solid's usePaste hook
usePaste((event: PasteEvent) => {
  if (!focusMode()) return; // Only paste in focus mode

  const agentId = activeAgent?.id;
  if (!agentId) return;

  const text = new TextDecoder().decode(event.bytes);
  if (!text) return;

  const pty = getAgentPty(agentId);
  if (!pty) return;

  // Check if the child CLI has bracketed paste mode enabled (DECSET 2004)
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
```

### Anti-Patterns to Avoid
- **Intercepting keys in focus mode:** Do NOT add any shortcut interception in focus mode except Ctrl+Escape. The whole point of the two-state model is to avoid tmux-style prefix complexity.
- **Encoding keys as raw characters:** Do NOT just use `e.sequence` directly. Special keys (arrows, function keys), modifier combinations (Ctrl+C = \x03), and mode-dependent encoding (DECCKM for arrows) require proper VT encoding.
- **Stateless encoding:** Do NOT ignore the emulator's cursor key mode. Arrow keys produce `\x1b[A` in normal mode but `\x1bOA` in application mode. The encoder must query the emulator.
- **Blocking on key encode:** Do NOT use async operations in the key handler. Key encoding and PTY writes must be synchronous for responsive typing.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| VT key sequence encoding | Custom escape sequence builder | Ghostty native encoder + openmux fallback | VT encoding has 50+ edge cases: cursor key modes, kitty protocol, modifier encoding, shifted symbols, numpad handling. The native encoder handles all of them. |
| Key code mapping | Manual key name to VT code translation | openmux's SPECIAL_KEY_MAP + PUNCT_KEY_MAP + SHIFTED_SYMBOLS tables | These are exhaustive lookup tables covering all standard terminal key codes, already tested. |
| Bracketed paste detection | Custom escape sequence parser | `emulator.getMode(2004)` via FFI | The emulator already tracks all DEC private modes from DECSET/DECRST sequences. Mode 2004 is bracketed paste. |
| Cursor key mode detection | Parsing DECSET 1 sequences manually | `emulator.getCursorKeyMode()` already implemented | The emulator already tracks DECCKM (mode 1). |

**Key insight:** Terminal key encoding is deceptively complex. The Ghostty encoder handles hundreds of edge cases including kitty keyboard protocol extensions, numlock state, modifier consumption, and platform-specific Option-as-Alt mapping. The fallback encoder covers the 90% case for startup. Together they provide reliable, mode-aware encoding.

## Common Pitfalls

### Pitfall 1: Alt vs Option Key Mapping
**What goes wrong:** On macOS, the Option key can either produce Unicode characters (e.g., Option+A = a-ring) or act as Alt (producing ESC prefix sequences). Different terminal emulators handle this differently.
**Why it happens:** @opentui/core's KeyEvent has `option` (true when Option is pressed on macOS) while the encoder expects `alt`. These are semantically different on macOS.
**How to avoid:** Map `e.option` to `alt` in the key event adapter. The encoder handles macOS Option-as-Alt mapping internally.
**Warning signs:** Special characters appearing instead of escape sequences when Option+key is pressed.

### Pitfall 2: Ctrl+Escape Detection
**What goes wrong:** Ctrl+Escape may not produce a distinct key event on all terminal emulators. Some terminals send just ESC (\x1b) for both Escape and Ctrl+Escape.
**Why it happens:** The escape key is already \x1b, and Ctrl doesn't modify it further in legacy encoding.
**How to avoid:** Test with the actual host terminal (user appears to use a modern terminal). @opentui/core should distinguish via kitty keyboard protocol if the host terminal supports it. The `e.ctrl` flag and `e.name === 'escape'` should be reliable with kitty protocol enabled.
**Warning signs:** Unable to exit focus mode; Escape alone triggering unfocus.

### Pitfall 3: Swallowing Keystrokes During Focus Transitions
**What goes wrong:** When entering/exiting focus mode, the Enter or Ctrl+Escape keypress itself gets forwarded to the PTY.
**Why it happens:** The key event handler calls `e.preventDefault()` but the sequence might already be partially processed.
**How to avoid:** Call `e.preventDefault()` immediately when detecting focus transitions, before any forwarding logic. Return early from the handler.
**Warning signs:** Extra newlines appearing in the terminal when entering focus mode.

### Pitfall 4: Missing FFI Symbol Declarations
**What goes wrong:** Runtime crash when trying to call ghostty_key_encoder_* or ghostty_key_event_* functions.
**Why it happens:** The symbols are compiled into libghostty-vt.dylib (main.zig exports them) but not declared in `src/terminal/ffi.ts`.
**How to avoid:** Add all 16 key_encoder + key_event FFI symbol declarations to ffi.ts before building the native encoder adapter.
**Warning signs:** Bun FFI errors about undefined symbols.

### Pitfall 5: Scroll State Desync on Input
**What goes wrong:** User types while scrolled up, input goes to PTY but view doesn't jump to bottom.
**Why it happens:** The scroll offset is managed by TerminalContext separately from key forwarding.
**How to avoid:** Call `terminal.scrollToBottom(agentId)` in the key forwarding function before writing to PTY. The existing `scrollToBottom` method sets `viewportOffset = 0` and `isAtBottom = true`.
**Warning signs:** User types but can't see what they're typing because view is scrolled up.

### Pitfall 6: Focus Mode Persists After Agent Removal
**What goes wrong:** User is in focus mode, removes the agent, and gets stuck in focus mode with no PTY to write to.
**Why it happens:** The focus mode signal is independent of the active agent lifecycle.
**How to avoid:** Exit focus mode automatically when the active agent changes (tab switch, agent removal, session switch). Add a reactive effect that clears focus mode when `activeAgent` changes.
**Warning signs:** Keyboard stops working after closing a focused agent.

## Code Examples

### FFI Symbol Declarations for Key Encoder
```typescript
// Add to src/terminal/ffi.ts dlopen call:

// Key event lifecycle
ghostty_key_event_new: {
  args: [FFIType.pointer, FFIType.pointer], // allocator, result
  returns: FFIType.i32, // Result enum
},
ghostty_key_event_free: {
  args: [FFIType.pointer],
  returns: FFIType.void,
},
ghostty_key_event_set_action: {
  args: [FFIType.pointer, FFIType.i32],
  returns: FFIType.void,
},
ghostty_key_event_set_key: {
  args: [FFIType.pointer, FFIType.i32],
  returns: FFIType.void,
},
ghostty_key_event_set_mods: {
  args: [FFIType.pointer, FFIType.i32], // KeyMods is packed struct = u16, but sent as i32
  returns: FFIType.void,
},
ghostty_key_event_set_consumed_mods: {
  args: [FFIType.pointer, FFIType.i32],
  returns: FFIType.void,
},
ghostty_key_event_set_composing: {
  args: [FFIType.pointer, FFIType.bool],
  returns: FFIType.void,
},
ghostty_key_event_set_utf8: {
  args: [FFIType.pointer, FFIType.pointer, FFIType.i32], // event, utf8_ptr, len
  returns: FFIType.void,
},
ghostty_key_event_set_unshifted_codepoint: {
  args: [FFIType.pointer, FFIType.u32],
  returns: FFIType.void,
},

// Key encoder lifecycle
ghostty_key_encoder_new: {
  args: [FFIType.pointer, FFIType.pointer], // allocator, result
  returns: FFIType.i32,
},
ghostty_key_encoder_free: {
  args: [FFIType.pointer],
  returns: FFIType.void,
},
ghostty_key_encoder_setopt: {
  args: [FFIType.pointer, FFIType.i32, FFIType.pointer], // encoder, option_enum, value_ptr
  returns: FFIType.void,
},
ghostty_key_encoder_encode: {
  args: [FFIType.pointer, FFIType.pointer, FFIType.pointer, FFIType.i32, FFIType.pointer],
  // encoder, event, out_buf, out_len, out_written_ptr
  returns: FFIType.i32,
},
```

### ITerminalEmulator Interface Extension
```typescript
// Add to emulator-interface.ts:
/** Get kitty keyboard protocol flags (mode 2048 stack). */
getKittyKeyboardFlags(): number;

/** Query a specific DEC private mode (e.g., 2004 for bracketed paste). */
getMode(mode: number): boolean;
```

### Focus Mode in SessionContext
```typescript
// Add to SessionState:
focusMode: boolean;

// Add to SessionContextValue:
focusMode: () => boolean;
enterFocusMode: () => void;
exitFocusMode: () => void;

// Implementation:
const enterFocusMode = () => {
  const agent = getActiveSession()?.agents.find(a => a.id === getActiveSession()?.activeAgentId);
  if (agent?.status === 'running') {
    setState('focusMode', true);
  }
};

const exitFocusMode = () => {
  setState('focusMode', false);
};

// Auto-exit on agent change:
// Use createEffect watching activeAgentId to clear focus mode
```

### Snap-to-Bottom on Input
```typescript
// Before writing to PTY:
const scrollState = terminal.getScrollState(agentId);
if (!scrollState.isAtBottom) {
  terminal.scrollToBottom(agentId);
}
```

## Discretion Recommendations

### Key Encoding: Use Dual-Path (Native + Fallback)
**Recommendation:** Implement both the native Ghostty encoder via FFI AND the TypeScript fallback, matching the openmux pattern exactly.
**Rationale:** The native encoder is more correct (handles kitty protocol, complex modifier encoding) but the fallback covers startup races and test environments. The dual-path has zero downside.

### Scroll Keys in Focus Mode: Forward to PTY
**Recommendation:** Forward Shift+PageUp/Down to PTY in focus mode rather than intercepting for Chofer scrollback.
**Rationale:** In focus mode, "all keys go to PTY" is the contract. Users who want to scroll can exit focus mode first (Ctrl+Escape), scroll, then re-enter (Enter). This avoids ambiguity about which keys are "special" in focus mode.

### Bracketed Paste Detection: Query emulator.getMode(2004)
**Recommendation:** Use the existing `getMode()` method on the native terminal to query DEC private mode 2004.
**Rationale:** `GhosttyVtTerminal.getMode(mode, isAnsi)` already exists and works. Mode 2004 is the standard bracketed paste mode. The emulator tracks it from DECSET/DECRST sequences the child CLI sends. No new FFI symbols needed for this.

### Status Bar Focus Indicator: Replace hint text
**Recommendation:** When focused, replace the right-side shortcut hints with a focused indicator: cyan "FOCUSED" badge + "Ctrl+Esc to exit" hint.
**Rationale:** The shortcut hints are irrelevant in focus mode (shortcuts don't work). Replacing them with the focus indicator is space-efficient and informative.

### Enter on Stopped/Error Agent: Show Toast Message
**Recommendation:** When user presses Enter on an agent with status "stopped" or "error", show a toast message like "Agent is stopped -- restart to interact" rather than silently doing nothing.
**Rationale:** Provides feedback. Silently ignoring Enter is confusing.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Prefix-based input (tmux-style Ctrl+B prefix) | Two-state focus mode (Enter/Ctrl+Escape) | User decision for this project | Simpler mental model; avoids prefix key conflicts |
| xterm.js key encoding in JavaScript | Ghostty native encoder via Zig FFI | openmux pattern | More accurate, supports kitty protocol natively |
| Manual VT sequence builders | libghostty-vt key_encode.zig | Ghostty project | Handles 200+ edge cases including kitty keyboard protocol |

## Open Questions

1. **KeyMods packed struct FFI layout**
   - What we know: Zig KeyMods is a packed struct with bit fields (shift, ctrl, alt, super, etc.). The C API uses it as a parameter directly.
   - What's unclear: The exact bit layout for FFI calls from Bun. Openmux passes it as an integer bitmask (MOD_SHIFT=1, MOD_CTRL=2, MOD_ALT=4).
   - Recommendation: Follow openmux's approach exactly -- pass mods as an integer bitmask with the same constants.

2. **Ctrl+Escape in different terminals**
   - What we know: Modern terminals with kitty protocol distinguish Ctrl+Escape. Legacy terminals may not.
   - What's unclear: Whether @opentui can reliably detect Ctrl+Escape in all terminal environments.
   - Recommendation: Test with the actual development terminal. If Ctrl+Escape is unreliable, consider an alternative like double-Escape or Ctrl+] as fallback, but only if testing reveals a problem.

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | bun:test |
| Config file | bunfig.toml (with [test] preload) |
| Quick run command | `bun test src/terminal/__tests__/ src/lib/__tests__/` |
| Full suite command | `bun test` |

### Phase Requirements to Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| INPT-01 | Key events encode and forward to PTY write | unit | `bun test src/terminal/__tests__/key-encoder.test.ts -t "encode"` | No -- Wave 0 |
| INPT-02 | Special keys (Ctrl+C, arrows, Tab, etc.) produce correct VT sequences | unit | `bun test src/terminal/__tests__/key-encoder.test.ts -t "special"` | No -- Wave 0 |
| INPT-02 | Cursor key mode affects arrow encoding (normal vs application) | unit | `bun test src/terminal/__tests__/key-encoder.test.ts -t "cursor"` | No -- Wave 0 |
| INPT-03 | Focus mode gates shortcut handling | unit | `bun test src/commands/__tests__/focus-mode.test.ts` | No -- Wave 0 |

### Sampling Rate
- **Per task commit:** `bun test src/terminal/__tests__/ src/commands/__tests__/`
- **Per wave merge:** `bun test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `src/terminal/__tests__/key-encoder.test.ts` -- covers INPT-01, INPT-02 (key encoding unit tests)
- [ ] `src/terminal/__tests__/key-encoder-fallback.test.ts` -- covers INPT-02 (fallback encoding for special keys)
- [ ] `src/commands/__tests__/focus-mode.test.ts` -- covers INPT-03 (focus mode gating logic)

## Sources

### Primary (HIGH confidence)
- openmux `src/terminal/key-encoder.ts` -- Main adapter pattern (encodeKeyForEmulator)
- openmux `src/terminal/key-encoder/native.ts` -- Native Ghostty encoder class with FFI (GhosttyKeyEncoder)
- openmux `src/terminal/key-encoder/fallback.ts` -- Conservative fallback encoder
- openmux `src/terminal/key-encoder/types.ts` -- KeyEncoderOptions interface
- openmux `src/terminal/focused-pty-registry.ts` -- Focus tracking pattern
- openmux `src/terminal/paste-intercepting-stdin.ts` -- Bracketed paste handling
- Chofer `src/terminal/ffi.ts` -- Existing FFI declarations (key encoder symbols NOT yet declared)
- Chofer `native/zig-ghostty-wrapper/src/main.zig` -- Confirms key_encode and key_event symbols ARE exported
- Chofer `native/zig-ghostty-wrapper/src/key_encode.zig` -- Native encoder wrapper (C API)
- Chofer `native/zig-ghostty-wrapper/src/key_event.zig` -- Native key event wrapper (C API)
- Chofer `src/terminal/native-terminal.ts` -- getMode() already available, getKittyKeyboardFlags not yet exposed
- Chofer `src/terminal/emulator-interface.ts` -- ITerminalEmulator v1 interface (needs extension)
- Chofer `src/commands/CommandContext.tsx` -- Existing keyboard handler (focus mode gate target)
- Chofer `src/services/pty.ts` -- getAgentPty().write() is the input forwarding target
- @opentui/core KeyEvent type -- name, ctrl, shift, option, meta, sequence, raw, eventType fields
- @opentui/solid hooks.d.ts -- useKeyboard, usePaste hooks

### Secondary (MEDIUM confidence)
- @opentui/core KeyHandler.d.ts -- preventDefault() flow for keyboard events
- @opentui/core PasteEvent -- bytes property, preventDefault support

### Tertiary (LOW confidence)
- Ctrl+Escape detection reliability across terminal emulators -- needs testing in actual environment

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all libraries already in use, openmux reference provides proven patterns
- Architecture: HIGH -- focus mode is a simple boolean gate, encoding pipeline well-understood from openmux
- Pitfalls: HIGH -- all pitfalls observed from openmux development and terminal multiplexer domain knowledge
- Key encoding: HIGH -- native encoder already compiled, openmux TypeScript adapter is a direct port target
- Paste handling: MEDIUM -- @opentui/solid `usePaste` hook available but not yet tested in Chofer; emulator.getMode(2004) path is solid

**Research date:** 2026-04-15
**Valid until:** 2026-05-15 (stable domain, no fast-moving dependencies)
