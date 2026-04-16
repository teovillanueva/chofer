---
phase: 04-terminal-view-rendering
plan: 02
subsystem: ui
tags: [solid-js, git, activity-indicators, tui, polling]

# Dependency graph
requires:
  - phase: 04-terminal-view-rendering (plan 01)
    provides: TerminalView, TerminalContext with version tracking, ContentArea wiring
  - phase: 03-context-layer
    provides: TerminalContext reactive bridge with getAgentVersion
provides:
  - Activity indicators per agent in TabBar (active/idle/none dots)
  - Aggregated activity indicators per session in Sidebar
  - Activity clears on focus (ACTV-02)
  - Git context service (branch, status, diff stats parsing)
  - GitPanel component (toggleable, right-side, 30 columns, auto-polling)
  - toggle-git-panel command (Ctrl+G)
affects: [05-input-forwarding, 06-lifecycle, 07-polish]

# Tech tracking
tech-stack:
  added: []
  patterns: [shared activity state helper, polling with skip-if-running guard, git porcelain parsing]

key-files:
  created:
    - src/services/git-context.ts
    - src/services/__tests__/git-context.test.ts
    - src/components/GitPanel.tsx
    - src/lib/activity.ts
  modified:
    - src/components/TabBar.tsx
    - src/components/Sidebar.tsx
    - src/components/ContentArea.tsx
    - src/components/StatusBar.tsx
    - src/contexts/SessionContext.tsx
    - src/commands/definitions.ts

key-decisions:
  - "Shared activity state helper in src/lib/activity.ts reused by TabBar and Sidebar"
  - "v1 activity heuristic: active (has unread output), idle (running, no unread), none (stopped/focused) -- needs-input deferred to future version"
  - "Git panel polling with skip-if-running guard prevents overlapping git commands"
  - "Activity dots track per-agent version vs last-seen-version for unread detection"

patterns-established:
  - "Activity state pattern: getAgentActivityState(status, isFocused, hasUnread) returns ActivityState"
  - "Aggregation pattern: aggregateActivityStates with priority ordering (yellow > cyan > gray > none)"
  - "Git polling pattern: setInterval with pollInProgress flag, immediate poll on mount/path change"

requirements-completed: [ACTV-01, ACTV-02, GIT-01]

# Metrics
duration: 4min
completed: 2026-04-16
---

# Phase 04 Plan 02: Activity Indicators & Git Panel Summary

**Per-agent activity dots in tabs/sidebar with unread detection, plus toggleable git context panel showing branch, changed files, and diff stats**

## Performance

- **Duration:** 4 min
- **Started:** 2026-04-16T00:24:37Z
- **Completed:** 2026-04-16T00:28:52Z
- **Tasks:** 2
- **Files modified:** 10

## Accomplishments
- Git context service with pure parsing functions for git status, diff numstat, and branch detection (14 unit tests)
- Activity indicators per agent in TabBar (filled cyan dot for unread, hollow gray for idle, no dot when focused)
- Session-level aggregated activity dots in Sidebar with priority-based aggregation
- Toggleable git panel (Ctrl+G) showing branch name, changed files with status icons and +/- line counts
- Git panel auto-polls every 5 seconds, skips overlapping polls, refreshes on session/tab switch

## Task Commits

Each task was committed atomically:

1. **Task 1: Create git context service with tests** - `fa10a96` (feat)
2. **Task 2: Add activity indicators, git panel, and wire everything together** - `503d198` (feat)

**Plan metadata:** (pending)

## Files Created/Modified
- `src/services/git-context.ts` - Git context polling service with pure parsing functions
- `src/services/__tests__/git-context.test.ts` - 14 unit tests for git parsing functions
- `src/components/GitPanel.tsx` - Right-side toggleable git panel (30 columns, auto-polling)
- `src/lib/activity.ts` - Shared activity state helper (getAgentActivityState, aggregateActivityStates)
- `src/components/TabBar.tsx` - Added per-agent activity dots with unread detection
- `src/components/Sidebar.tsx` - Added session-level aggregated activity dots
- `src/components/ContentArea.tsx` - Wired GitPanel alongside TerminalView in row layout
- `src/components/StatusBar.tsx` - Added Ctrl+G hint and GIT indicator
- `src/contexts/SessionContext.tsx` - Added gitPanelVisible state and toggleGitPanel
- `src/commands/definitions.ts` - Added toggle-git-panel command with Ctrl+G shortcut

## Decisions Made
- Shared activity state helper in src/lib/activity.ts to avoid logic duplication between TabBar and Sidebar
- v1 activity heuristic uses three states (active, idle, none) -- "needs-input" detection deferred to future version as it requires prompt pattern recognition
- Activity tracking uses TerminalContext version signals vs per-agent last-seen-version records
- Git panel polling uses pollInProgress flag to prevent overlapping git command execution
- Activity dots render as separate text elements with colored fg for clean visual separation

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Phase 04 (Terminal View Rendering) is complete with all plans executed
- Terminal rendering pipeline, activity indicators, and git panel are operational
- Ready for Phase 05: Input Forwarding (keyboard input → PTY stdin)
- Activity framework extensible for future "needs-input" detection

## Self-Check: PASSED

All 10 created/modified files verified on disk. Both task commits (fa10a96, 503d198) confirmed in git log. 14/14 tests passing.

---
*Phase: 04-terminal-view-rendering*
*Completed: 2026-04-16*
