# Phase 5: Input Forwarding - Context

**Gathered:** 2026-04-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Route keyboard input to the focused agent's PTY with correct encoding for interactive CLIs. Covers focus mode toggle, key encoding, special key handling, paste forwarding, and scrollback interaction. Requirements: INPT-01, INPT-02, INPT-03.

</domain>

<decisions>
## Implementation Decisions

### Focus mode model
- Two states: **unfocused** (Chofer navigation) and **focused** (all input goes to PTY)
- **Enter** to focus into the active agent's terminal
- **Ctrl+Escape** to exit focus mode (return to Chofer navigation)
- When unfocused, Chofer shortcuts work as-is (Ctrl+K palette, Alt+arrows nav, Alt+1-9 tabs, Ctrl+G git, Ctrl+B sidebar, etc.)
- When focused, ALL keys forwarded to PTY — Chofer intercepts nothing except Ctrl+Escape
- Rationale: 8 of 10 Chofer shortcuts collide with Claude CLI and/or Codex CLI keybindings (Ctrl+K, Ctrl+S, Ctrl+N, Ctrl+O, Ctrl+B, Ctrl+G, Ctrl+W, Ctrl+H all conflict)

### Visual feedback
- **Cyan border** on the content panel (the panel between sidebar and git panel) when in focus mode
- **Status bar** shows "FOCUSED — Ctrl+Esc to exit" hint while focused
- **Remove Phase 4 cursor overlay** — the reverse-video block cursor rendered by the TerminalView is redundant because agent CLIs (Claude, Codex) render their own cursor via VT sequences that the emulator already processes into cell content
- No cursor overlay in either focused or unfocused state

### Scrollback interaction
- Typing while scrolled up **snaps to bottom** automatically (standard terminal behavior)
- Input is forwarded to PTY and view jumps to live output

### Paste handling
- **Bracketed paste** supported — when the agent CLI has enabled bracketed paste mode (DECSET 2004), wrap pasted content with `\e[200~` ... `\e[201~` escape sequences
- Paste only works in **focus mode** (consistent with all-input-goes-to-agent model)
- Prevents accidental pastes when in navigation mode

### Claude's Discretion
- Key encoding implementation (native Ghostty encoder via FFI vs TypeScript fallback — openmux has both patterns in `key-encoder.ts`)
- Scroll key behavior in focus mode (whether Shift+PageUp/Down are intercepted for Chofer scrollback or forwarded to PTY)
- How to detect and respect bracketed paste mode from emulator state
- Status bar layout changes for focus indicator
- Whether Enter on an agent with no PTY (stopped/error state) attempts to focus or shows a message

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `getAgentPty(agentId)` in `src/services/pty.ts`: Returns `IPty` with `.write(data: string)` — the direct write path to forward input
- `useKeyboard` from `@opentui/solid`: Hooks into all KeyEvents with `name`, `ctrl`, `shift`, `option`, `meta`, `sequence`, `raw` properties
- `CommandContext.tsx`: Already handles Chofer shortcuts via `useOpenTUIKeyboard` — focus mode can gate this handler
- `ITerminalEmulator.getCursorKeyMode()`: Reports 'normal' vs 'application' for arrow key encoding
- `ghostty_terminal_get_kitty_keyboard_flags` and `ghostty_terminal_get_mode` in FFI: Available for mode-aware key encoding
- `key_encode.zig` and `key_event.zig` in `native/zig-ghostty-wrapper/src/`: Native Ghostty key encoder already extracted in Phase 2
- openmux `src/terminal/key-encoder.ts`: Reference implementation with native encoder + fallback pattern
- openmux `src/terminal/key-encoder/native.ts` and `fallback.ts`: Dual-path encoding strategy

### Established Patterns
- `useOpenTUIKeyboard` callback in `CommandContext.tsx` processes shortcuts in priority order with `e.preventDefault()` to consume events
- `matchesShortcut()` in `shortcut.ts` for declarative shortcut matching
- Solid.js signals for reactive state (focus mode state fits `createSignal<boolean>`)
- Service modules in `src/services/` for business logic

### Integration Points
- `CommandContext.tsx` keyboard handler — needs focus mode gate (skip shortcuts when focused)
- `ContentArea.tsx` — border styling needs to react to focus state
- `StatusBar.tsx` — needs focus mode indicator text
- `TerminalView.tsx` — cursor overlay removal
- `SessionContext` — may need `focusMode` signal alongside existing `sidebarVisible`, `gitPanelVisible`
- `TerminalContext` — scroll state management for snap-to-bottom on input

</code_context>

<specifics>
## Specific Ideas

- Focus mode inspired by IDE terminal panels — click/enter into terminal to type, escape out to navigate
- Cyan border matches common terminal focused-pane conventions
- The "all keys to PTY when focused" model avoids the complexity of prefix-based systems (tmux-style) while being more intuitive for users who think of Chofer as an IDE-like tool rather than a terminal multiplexer
- Status bar hint is non-intrusive — doesn't take extra vertical space

</specifics>

<deferred>
## Deferred Ideas

- None — discussion stayed within phase scope

</deferred>

---

*Phase: 05-input-forwarding*
*Context gathered: 2026-04-15*
