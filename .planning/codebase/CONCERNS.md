# Codebase Concerns

**Analysis Date:** 2026-04-15

## Tech Debt

**Missing Error Recovery in Git Operations:**
- Issue: Git operations in `src/services/git.ts` throw errors on failure but have no recovery mechanism. Failed clones leave partial state.
- Files: `src/services/git.ts` (lines 24-45, 62-94), `src/services/repository.ts` (line 14)
- Impact: Users cannot retry failed repository clones. Failed sessions leave orphaned disk artifacts.
- Fix approach: Implement retry logic with exponential backoff for clone/fetch. Add transaction-like cleanup on failure. Track pending operations in database.

**Command Registry Not Tested for Registration Order Dependency:**
- Issue: `registerAllCommands()` in `src/commands/definitions.ts` runs once at provider initialization. If command registration order matters or commands are dynamically added later, the system breaks silently.
- Files: `src/commands/CommandContext.tsx` (line 36), `src/commands/definitions.ts`
- Impact: Adding new commands dynamically (e.g., filtered by feature flags) will not appear in palette.
- Fix approach: Store command registry metadata to allow hot-reload. Implement command registration validation.

**Unused Logger Instance:**
- Issue: Logger is defined in `src/services/logger.ts` but never imported or used anywhere in the codebase.
- Files: `src/services/logger.ts`
- Impact: No operational visibility into errors or events. Critical git/db operations produce no logs.
- Fix approach: Wire logger into service calls, particularly around async operations and error paths.

**No Explicit Error Boundary for Bun.spawn Failures:**
- Issue: `src/commands/definitions.ts` lines 155, 166, 177, 198, 209, 220 call `Bun.spawn()` without checking return status or catching potential failures.
- Files: `src/commands/definitions.ts` (lines 155-222)
- Impact: If cursor, code, or open command is missing, user gets no feedback. Process silently fails.
- Fix approach: Add spawn result validation and toast error messages.

**Agent Status Never Updated:**
- Issue: Agent status is initialized to `"idle"` in `src/services/agent.ts` (line 13) and never updated to running/stopped/error.
- Files: `src/services/agent.ts`, `src/services/db.ts` (updateAgentStatus prepared statement exists but never called)
- Impact: UI shows all agents as "idle" forever, even when they're executing. No way to track execution state.
- Fix approach: Implement status update calls wherever agents are executed or cleaned up.

## Known Bugs

**Unsafe Index Access on Session Removal:**
- Symptoms: Switching to previous session after closing middle session may select wrong session
- Files: `src/contexts/SessionContext.tsx` (line 119)
- Trigger: Create 3 sessions, close the middle one, active index calculation fails
- Details: Line 119 uses `Math.max(0, idx - 1)` to select previous session, but doesn't account for scenarios where there are fewer sessions than expected
- Workaround: Close sessions in order (oldest first)
- Fix: Use `Math.max(0, Math.min(idx - 1, s.sessions.length - 1))` to guard against array bounds

**Duplicate Repository Detection Incomplete:**
- Symptoms: Can add same repo twice if second URL differs in scheme (https vs ssh)
- Files: `src/services/repository.ts` (lines 9-11)
- Trigger: First add `https://github.com/user/repo.git`, then `git@github.com:user/repo.git`
- Details: `findExistingRepo()` only matches exact URL or extracted name, doesn't normalize git URLs
- Workaround: Use consistent URL format when adding repos
- Fix: Normalize both git URLs and SSH URLs to a canonical form before comparison

**Toast Messages Not Guaranteed to Show on Rapid Failures:**
- Symptoms: Multiple error messages override each other; only last one visible
- Files: `src/commands/CommandContext.tsx` (lines 62-66)
- Trigger: Trigger multiple failed operations quickly (e.g., rapid invalid git URLs)
- Details: Toast timer resets on every message; previous message cleared before shown
- Workaround: Wait for toast to disappear before next action
- Fix: Queue toast messages or increase display duration; track shown messages

## Security Considerations

**No Input Validation on Git URLs:**
- Risk: Arbitrary shell command injection via git URL
- Files: `src/services/git.ts` (line 34), `src/services/repository.ts` (line 23)
- Current mitigation: Bun.spawn() uses array form (not shell), which is safe
- Recommendations: Still validate URL format (must start with valid git protocol or http/https). Reject paths containing shell metacharacters.

**Database File Permissions Not Restricted:**
- Risk: `~/.chofer/data.db` created with default umask (may be world-readable)
- Files: `src/services/db.ts` (lines 6-12)
- Current mitigation: None - relies on umask
- Recommendations: Explicitly `chmod(0600)` the database file after creation. Store sensitive data (future: API keys) encrypted.

**No Session Isolation:**
- Risk: If filesystem permissions allow, other users can read session repositories
- Files: `src/services/git.ts` (lines 5-6), database at `~/.chofer/`
- Current mitigation: Relies on home directory permissions
- Recommendations: Document that chofer directory must not be on shared filesystems. Add explicit permission checks on startup.

**Bun.spawn Environment Not Sanitized:**
- Risk: Inherits parent process environment, which may contain sensitive env vars
- Files: `src/services/git.ts` (lines 34, 49, 75, 86), `src/commands/definitions.ts` (lines 155-220)
- Current mitigation: None - spawned processes see all env vars
- Recommendations: Pass explicit minimal environment to Bun.spawn(). Filter sensitive vars like API_KEY, TOKEN, etc.

## Performance Bottlenecks

**Full State Reload on Every Session Change:**
- Problem: `choferDb.loadAll()` is called once at startup, but active session tracking is handled separately. No caching layer.
- Files: `src/contexts/SessionContext.tsx` (line 48)
- Cause: State loads all repos/sessions/agents upfront, but no incremental updates
- Improvement path: Implement incremental state updates instead of full reloads. Cache `loadAll()` result and update specific records.

**Registry Iteration on Every Command Palette Filter:**
- Problem: `getAvailableCommands()` iterates registry twice (O(n²)) to filter children
- Files: `src/commands/registry.ts` (lines 18-30)
- Cause: Line 22-24 iterates all commands to check if current command is a child
- Improvement path: Pre-compute parent-child relationships at registration time. Store set of child IDs.

**No Memoization of Palette Filtered Results:**
- Problem: If user types slowly, filter runs on every keystroke
- Files: `src/components/CommandPalette.tsx` (line 60)
- Cause: `createMemo()` works correctly, but no debounce on filter execution
- Improvement path: Add 100-200ms debounce on query changes to avoid recomputation during typing.

## Fragile Areas

**Command Execution Dynamic Fallback:**
- Files: `src/commands/CommandContext.tsx` (lines 154-160)
- Why fragile: String parsing of `new-session-in-${repoId}` is hardcoded. No type safety. If repoId contains special chars, routing breaks.
- Safe modification: Use a Command type discriminator instead of string prefix matching. Implement proper union types for dynamic commands.
- Test coverage: No tests for dynamic command routing. Edge cases: repo IDs with hyphens, empty repos, deleted repos during execution.

**Session Active Agent Selection Logic:**
- Files: `src/contexts/SessionContext.tsx` (lines 119, 157)
- Why fragile: `Math.max(0, idx - 1)` used twice with different intent. One removes session, one removes agent. If idx is 0 and length is 1, behavior undefined.
- Safe modification: Extract to helper function with clear semantics. Test all edge cases (single item, removing first/last).
- Test coverage: No tests for removal edge cases.

**Breadcrumb State in CommandPalette:**
- Files: `src/components/CommandPalette.tsx` (lines 37-48, 90-92)
- Why fragile: Breadcrumb state is independent from palette commands. If `initialBreadcrumb` changes while palette is open, state may diverge.
- Safe modification: Make initialBreadcrumb reactive, use `createEffect()` to sync.
- Test coverage: No tests for palette state consistency during rapid opens/closes.

## Scaling Limits

**Database as Single Point of Failure:**
- Current capacity: SQLite handles reasonable counts (100s of repos, 1000s of sessions)
- Limit: SQLite becomes slow above ~100K records. Single write-lock blocks all operations.
- Scaling path: Implement transaction batching. Consider moving to better concurrent DB (PostgreSQL) if large-scale multi-session management needed.

**File System Clone Per Session:**
- Current capacity: Disk I/O for `git clone --local` is fast, but each session copies full .git directory
- Limit: Large repos (>1GB) create 1GB per session. Cloning 100 sessions = 100GB
- Scaling path: Implement worktree-based sessions instead of full clones. Or use git shallow clones with `--depth`.

**In-Memory Command Registry:**
- Current capacity: Registry holds all commands in memory, parsed at startup
- Limit: Not a bottleneck for typical usage (50-100 commands), but not optimal for lazy loading
- Scaling path: Lazy-load command definitions. Implement command groups that register on-demand.

## Dependencies at Risk

**@opentui/solid ^0.1.99 - Pre-Release:**
- Risk: Major breaking changes possible in minor updates. Library may be abandoned.
- Impact: If upstream breaks API, TUI components crash
- Migration plan: Pin exact version (remove ^). Monitor GitHub repo for activity. Have fallback plan to switch to ink.js or similar if unmaintained.

**Babel & TypeScript Versions Loose:**
- Risk: `babel-preset-solid` 1.9.9 is pinned, but Babel is ^7.29.0 (could be 7.99.0)
- Impact: Babel updates could break JSX compilation silently
- Migration plan: Pin Babel to exact version used in development. Add CI check for dependency lock changes.

**No Lock File Validation in CI:**
- Risk: `bun.lockb` is binary, changes hard to review
- Impact: Malicious dependency bump goes unnoticed
- Migration plan: Add dependency audit to CI. Use `bun audit` before each commit.

## Missing Critical Features

**No Session Persistence Across CLI Invocations:**
- Problem: Session state stored in DB, but terminal/agent output is not persisted. CLI invocations start fresh.
- Blocks: Cannot resume interrupted work. Agent state lost on restart.

**No Agent Execution Backend:**
- Problem: Agent records exist, but no actual execution. Placeholder text says "Terminal will be embedded here"
- Blocks: Core feature (managing multiple AI agents) not implemented. UI structure is there but no actual agent spawning/communication.

**No Git Output or Feedback During Clone:**
- Problem: Clone operations show "Cloning repository..." but no progress feedback
- Blocks: User cannot see if operation is hung or progressing. Large repos feel stuck.

## Test Coverage Gaps

**No Tests for Session State Machine:**
- What's not tested: Adding/removing sessions, switching active session, agent lifecycle
- Files: `src/contexts/SessionContext.tsx`
- Risk: State mutations could corrupt database silently. Edge cases (concurrent operations, rapid toggles) cause crashes.
- Priority: High

**No Tests for Command Registry and Execution:**
- What's not tested: Command registration, palette filtering, dynamic commands, shortcuts
- Files: `src/commands/registry.ts`, `src/commands/CommandContext.tsx`, `src/commands/definitions.ts`
- Risk: Commands silently fail to route. New commands override existing ones without warning.
- Priority: High

**No Tests for Git Operations:**
- What's not tested: Clone failure, fetch failure, session workcopy creation, error cases
- Files: `src/services/git.ts`
- Risk: Corrupted clones left on disk. Failed operations don't clean up. File permissions issues undetected.
- Priority: High

**No Tests for Database Schema Integrity:**
- What's not tested: Foreign key constraints, cascade deletes, concurrent writes
- Files: `src/services/db.ts`
- Risk: Orphaned records, inconsistent state, data loss on concurrent operations
- Priority: Medium

**No End-to-End Tests:**
- What's not tested: Full flow (add repo → create session → list agents → interact with CLI)
- Risk: Integration bugs only discovered in production
- Priority: Medium

**No UI Component Tests:**
- What's not tested: CommandPalette filtering, Sidebar rendering, tab navigation
- Files: `src/components/CommandPalette.tsx`, `src/components/Sidebar.tsx`, `src/components/TabBar.tsx`
- Risk: UI state bugs, broken navigation, rendering crashes
- Priority: Low

---

*Concerns audit: 2026-04-15*
