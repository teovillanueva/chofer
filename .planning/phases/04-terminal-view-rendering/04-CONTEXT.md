# Phase 4: Terminal View Rendering - Context

**Gathered:** 2026-04-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Render live agent terminal output in the TUI content area with dirty-row optimization, activity indicators for unread output in sidebar and tabs, git context panel showing branch/changed files/diff stats, and multi-agent tab switching with instant terminal rendering. This phase delivers the visual layer consuming the reactive TerminalContext (Phase 3) and emulator engine (Phase 2).

</domain>

<decisions>
## Implementation Decisions

### Activity indicators
- Three visual states per agent:
  - **Active** (streaming output) = spinner animation character
  - **Idle** (no recent output, process running) = gray dot
  - **Needs input / finished** (waiting for user) = yellow dot
- Dots appear in both **tab bar** (per agent) and **sidebar** (per session)
- Session-level dot in sidebar uses **highest priority aggregation**: yellow > spinner > gray
- Yellow "needs input" dot **clears on tab focus** (switching to that agent's tab)

### Terminal display
- Terminal fills the **entire content area** below the tab bar — full pane, no extra borders/padding around terminal content
- Scrolling is managed by the CLI agent itself — Chofer renders what the emulator provides without app-level scroll intervention
- Scrollback history browsing (scrolling up past viewport) uses Phase 3's scrollBy/setScrollOffset
- **Cursor is rendered** — show the emulator cursor position even before input forwarding is wired (Phase 5)

### Git context panel
- **Right-side panel** (like sidebar but on the right) showing git context for the active session's worktree
- Content: current branch name, list of changed files with status icons (M/A/D), +/- line counts per file and totals
- **Auto-refresh via polling** — poll interval at Claude's discretion
- **Toggleable** with a keyboard shortcut — hidden by default, shown on demand
- **Fixed width ~30 columns** — mirrors sidebar width approach

### Multi-agent tab switching
- **Instant render** — switching tabs immediately shows the full terminal state, no loading/transition
- **All agents process output in background** — inactive agents still parse PTY output so state is always current and activity indicators stay accurate
- Tab highlight is the only visual feedback on switch — no flash or animation
- Git panel refreshes to reflect the active agent's worktree on tab switch

### Claude's Discretion
- Empty cell rendering approach (transparent vs terminal-default background)
- Active tab vs mounted-but-hidden render strategy for inactive terminals
- Spinner animation character and timing
- How to detect "needs input" vs "idle" state (heuristic for when agent is waiting)
- Git poll interval duration
- Git panel toggle keyboard shortcut binding
- Git panel internal layout and styling
- Terminal renderer component architecture (row-based, cell-based, etc.)
- Cursor rendering style (block, underline, etc.)

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `TerminalContext` (`src/contexts/TerminalContext.tsx`): `useTerminal()` provides `getAgentVersion`, `getEmulator`, `getScrollState` — the pull-based reactive bridge for rendering
- `ITerminalEmulator` (`src/terminal/emulator-interface.ts`): `getDirtyUpdate(scrollState)` for incremental updates, `getTerminalState()` for full state
- `TerminalCell` type (`src/terminal/types.ts`): Full cell data with `char`, `fg`/`bg` RGB, bold/italic/underline/etc., width
- `DirtyTerminalUpdate` type: `dirtyRows` Map, cursor, scrollState, isFull flag — ready for dirty-row rendering
- `ContentArea.tsx`: Has placeholder "Terminal will be embedded here" — direct integration point
- `TabBar.tsx`: Agent tabs with active highlight — needs activity dot addition
- `Sidebar.tsx`: Session list with agent count — needs activity indicator addition
- `StatusBar.tsx`: Bottom bar — can display branch if git panel is hidden
- openmux `components/terminal-view/`: Reference for cell-rendering, terminal-renderer, scrollback-guard patterns

### Established Patterns
- Solid.js `<Show>`/`<For>` for conditional/list rendering
- `@opentui/solid` box/text primitives for TUI layout
- `createSignal`/`createMemo` for reactive computation
- Service modules in `src/services/` for business logic (git service for branch/status)
- Sidebar toggle pattern: `state.sidebarVisible` signal — git panel can follow same pattern

### Integration Points
- `ContentArea.tsx` inner box (flexGrow=1) — replace placeholder with TerminalView component
- `TabBar.tsx` agent tab render — add activity dot before/after agent name
- `Sidebar.tsx` session row — add aggregated activity dot
- `SessionContext` — may need `gitPanelVisible` state alongside `sidebarVisible`
- `TerminalContext.getAgentVersion(agentId)` — drives reactive re-render when terminal content changes
- `TerminalContext.getEmulator(agentId)?.getDirtyUpdate(scrollState)` — incremental terminal data for renderer
- `src/services/git.ts` — extend with branch detection and status commands for git panel

</code_context>

<specifics>
## Specific Ideas

- Activity indicator concept: spinner for active agents, gray dot for idle, yellow dot for needs-input — propagates to session level in sidebar via highest-priority aggregation
- Git panel inspired by IDE git panels — right-side panel with branch, file list, diff stats
- Terminal should feel like a real embedded terminal — full pane rendering with visible cursor
- Tab switching is instant with no transitions — all agents process output in background

</specifics>

<deferred>
## Deferred Ideas

- Full inline diff preview in git panel (selected file shows diff) — future enhancement to git panel
- Git panel file selection/navigation with keyboard — future phase or enhancement

</deferred>

---

*Phase: 04-terminal-view-rendering*
*Context gathered: 2026-04-15*
